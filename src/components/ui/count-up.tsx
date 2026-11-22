"use client";

import { useEffect, useRef } from "react";

const DURATION = 700;

/**
 * Counts up to a number once. The server renders the final value, so it reads
 * correctly with no JavaScript or with reduced motion.
 */
export function CountUp({
  value,
  decimals = 0,
  suffix = "",
}: {
  value: number;
  decimals?: number;
  suffix?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const final = `${value.toFixed(decimals)}${suffix}`;

  useEffect(() => {
    const element = ref.current;
    if (!element || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min((now - started) / DURATION, 1);
      const eased = 1 - (1 - progress) ** 3;
      element.textContent = `${(value * eased).toFixed(decimals)}${suffix}`;
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      element.textContent = `${value.toFixed(decimals)}${suffix}`;
    };
  }, [value, decimals, suffix]);

  return (
    <span ref={ref} className="tabular-nums">
      {final}
    </span>
  );
}
