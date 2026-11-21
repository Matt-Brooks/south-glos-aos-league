import type { CSSProperties } from "react";

/** Colours for a heat step from 1 (least) to 4 (most). */
export function heatStyle(level: number): CSSProperties | undefined {
  if (level === 0) return undefined;
  return {
    background: `var(--heat-${level})`,
    color: `var(--heat-${level}-ink)`,
  };
}

const BANDS = ["Up to 25%", "26-50%", "51-75%", "Over 75%"];

export function HeatLegend({ label }: { label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground/70">
      <span>{label}</span>
      {BANDS.map((band, index) => (
        <span key={band} className="inline-flex items-center gap-1">
          <span
            aria-hidden="true"
            className="inline-block size-3 rounded-sm"
            style={heatStyle(index + 1)}
          />
          {band}
        </span>
      ))}
    </div>
  );
}
