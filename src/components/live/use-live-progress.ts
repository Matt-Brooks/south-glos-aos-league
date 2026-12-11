"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { liveProgressAction, setTrackersAction } from "@/app/[game]/upcoming/actions";
import { clampTracker, type TrackerDef } from "@/lib/planned/progress";
import { reach } from "@/lib/planned/reach";
import type { PlannedProgressView } from "@/lib/planned/view";

const POLL_MS = 10_000;
const SAVE_AFTER_MS = 700;
const RETRY_MS = 5_000;

/** ok, offline (nothing waiting to save) or unsaved (counters waiting for the connection). */
export type LiveConnection = "ok" | "offline" | "unsaved";

/**
 * The scores and counters saved for this game, kept in step with other devices
 * by polling while the page is visible. Counter taps show at once and are saved
 * together after a short pause, so a burst of taps is one save.
 */
export function useLiveProgress(plannedId: number, initial: PlannedProgressView, initialStatus: string, defs: TrackerDef[]) {
  const [progress, setProgress] = useState(initial);
  const [status, setStatus] = useState(initialStatus);
  const [error, setError] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  // The last request got no answer (no signal, or the site couldn't be reached).
  const [offline, setOffline] = useState(false);
  // Seats whose counters failed to save for that reason. They're retried until they go through.
  const [unsavedSeats, setUnsavedSeats] = useState<ReadonlySet<number>>(new Set());
  // Counters changed here but not saved yet, by seat index. Polls leave them alone.
  const pending = useRef<Map<number, Record<string, number>>>(new Map());
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const markUnsaved = (seatIndex: number, unsaved: boolean) =>
    setUnsavedSeats((current) => {
      if (current.has(seatIndex) === unsaved) return current;
      const next = new Set(current);
      if (unsaved) next.add(seatIndex);
      else next.delete(seatIndex);
      return next;
    });

  const refresh = useCallback(async () => {
    const result = await reach(() => liveProgressAction(plannedId));
    if (!result.ok) {
      if ("offline" in result) setOffline(true);
      return;
    }
    setOffline(false);
    setStatus(result.status);
    setProgress((current) => ({
      ...result.progress,
      seats: result.progress.seats.map((seat, index) =>
        pending.current.has(index) ? { ...seat, trackers: current.seats[index].trackers } : seat,
      ),
    }));
  }, [plannedId]);

  // Sends one seat's unsaved counters. With no connection they stay pending and are sent again shortly.
  const flush = useCallback(
    async function send(seatIndex: number): Promise<void> {
      const values = pending.current.get(seatIndex);
      if (!values) return;
      const result = await reach(() => setTrackersAction(plannedId, seatIndex + 1, values));
      if (!result.ok && "offline" in result) {
        setOffline(true);
        markUnsaved(seatIndex, true);
        // A newer tap has already set its own save.
        if (pending.current.get(seatIndex) === values) {
          clearTimeout(timers.current.get(seatIndex));
          timers.current.set(seatIndex, setTimeout(() => void send(seatIndex), RETRY_MS));
        }
        return;
      }
      setOffline(false);
      markUnsaved(seatIndex, false);
      // A newer tap while saving keeps its own pending values.
      if (pending.current.get(seatIndex) === values) pending.current.delete(seatIndex);
      if (result.ok) {
        setError(null);
        setNeedsCode(false);
      } else {
        setError(result.error);
        setNeedsCode(!!result.needsCode);
        void refresh();
      }
    },
    [plannedId, refresh],
  );

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    // Back online: send anything still waiting straight away, then catch up.
    const online = () => {
      for (const seatIndex of pending.current.keys()) {
        clearTimeout(timers.current.get(seatIndex));
        void flush(seatIndex);
      }
      void refresh();
    };
    const interval = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("online", online);
    const saving = timers.current;
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("online", online);
      saving.forEach((timer) => clearTimeout(timer));
    };
  }, [refresh, flush]);

  const setTracker = (seatIndex: number, key: string, value: number) => {
    const def = defs.find((d) => d.key === key);
    if (!def) return;
    const next = clampTracker(def, value);
    setProgress((current) => ({
      ...current,
      seats: current.seats.map((seat, index) =>
        index === seatIndex ? { ...seat, trackers: { ...seat.trackers, [key]: next } } : seat,
      ),
    }));
    pending.current.set(seatIndex, { ...pending.current.get(seatIndex), [key]: next });
    clearTimeout(timers.current.get(seatIndex));
    timers.current.set(seatIndex, setTimeout(() => void flush(seatIndex), SAVE_AFTER_MS));
  };

  const connection: LiveConnection = unsavedSeats.size > 0 ? "unsaved" : offline ? "offline" : "ok";
  return { progress, setProgress, status, setTracker, refresh, error, needsCode, connection };
}
