"use client";

import { useEffect } from "react";

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

/** Keeps the screen on while the page is open, where the browser allows it. */
export function useWakeLock() {
  useEffect(() => {
    const wakeLock = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } })
      .wakeLock;
    if (!wakeLock) return;
    let sentinel: WakeLockSentinelLike | null = null;
    let stopped = false;
    const take = async () => {
      try {
        const next = await wakeLock.request("screen");
        if (stopped) await next.release();
        else sentinel = next;
      } catch {
        // Low battery or a hidden tab: the screen just sleeps as normal.
      }
    };
    // The browser drops the lock when the tab is hidden, so take it again on return.
    const onVisible = () => {
      if (document.visibilityState === "visible") void take();
    };
    void take();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release().catch(() => {});
    };
  }, []);
}
