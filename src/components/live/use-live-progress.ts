"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { liveProgressAction, setTrackersAction } from "@/app/[game]/upcoming/actions";
import { clampTracker, type TrackerDef } from "@/lib/planned/progress";
import type { PlannedProgressView } from "@/lib/planned/view";

const POLL_MS = 10_000;
const SAVE_AFTER_MS = 700;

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
  // Counters changed here but not saved yet, by seat index. Polls leave them alone.
  const pending = useRef<Map<number, Record<string, number>>>(new Map());
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const refresh = useCallback(async () => {
    const result = await liveProgressAction(plannedId);
    if (!result.ok) return;
    setStatus(result.status);
    setProgress((current) => ({
      ...result.progress,
      seats: result.progress.seats.map((seat, index) =>
        pending.current.has(index) ? { ...seat, trackers: current.seats[index].trackers } : seat,
      ),
    }));
  }, [plannedId]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const interval = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    const saving = timers.current;
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
      saving.forEach((timer) => clearTimeout(timer));
    };
  }, [refresh]);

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
    timers.current.set(
      seatIndex,
      setTimeout(async () => {
        const values = pending.current.get(seatIndex);
        if (!values) return;
        const result = await setTrackersAction(plannedId, seatIndex + 1, values);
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
      }, SAVE_AFTER_MS),
    );
  };

  return { progress, setProgress, status, setTracker, refresh, error, needsCode };
}
