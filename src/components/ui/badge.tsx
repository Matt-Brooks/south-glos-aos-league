import type { ReactNode } from "react";
import { factionColour } from "@/lib/design/factions";

const TONES = {
  neutral: "border-line-strong bg-raised text-foreground",
  ember: "border-ember/60 bg-ember/15 text-ember-soft",
  brass: "border-brass/60 bg-brass/15 text-brass",
  steel: "border-steel/60 bg-steel/15 text-steel",
  win: "border-win/60 bg-win/15 text-win",
  loss: "border-loss/60 bg-loss/15 text-loss",
};

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <span className={`inline-flex items-center rounded-chip border px-1.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>
      {children}
    </span>
  );
}

/** A faction's name with its colour as a small original diamond marker. */
export function FactionName({
  faction,
  fallback = "Faction not recorded",
  className = "",
}: {
  faction: string | null;
  fallback?: string;
  className?: string;
}) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
      <span
        aria-hidden="true"
        className="inline-block size-2 shrink-0 rotate-45 rounded-[1px]"
        style={{ background: factionColour(faction) }}
      />
      <span className="min-w-0 break-words">{faction ?? fallback}</span>
    </span>
  );
}
