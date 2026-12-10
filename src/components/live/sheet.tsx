"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { TIER_LABELS } from "@/components/tactic-cards";
import { FactionName } from "@/components/ui/badge";
import type { TableUnit } from "@/lib/ask/types";
import type { TacticCardView } from "@/lib/reference/queries";
import type { UnitWeapon } from "@/lib/unit-data/types";
import { headlineStats } from "@/lib/ask/headline";
import { StatBoxes } from "./unit-tile";

/** A full-screen sheet over in-game mode. Escape or the close button shuts it. */
export function Sheet({
  title,
  subtitle,
  onClose,
  children,
  testId,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  testId: string;
}) {
  const headingId = useId();
  const close = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    // Focus moves in, and goes back to whatever opened the sheet when it shuts.
    const opener = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      opener?.focus?.();
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      data-testid={testId}
      className="fixed inset-0 z-50 animate-sheet overflow-y-auto overscroll-contain bg-background"
    >
      <div className="sticky top-0 z-10 border-b border-line bg-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-start gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 id={headingId} className="font-display text-title leading-tight font-bold uppercase">
              {title}
            </h2>
            {subtitle && <div className="mt-1 text-base text-muted">{subtitle}</div>}
          </div>
          <button
            ref={close}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-14 shrink-0 items-center justify-center rounded-full border border-line-strong bg-raised text-3xl leading-none"
          >
            ×
          </button>
        </div>
      </div>
      <div className="mx-auto max-w-3xl space-y-6 px-4 pt-4 pb-40 text-base">{children}</div>
    </div>
  );
}

function SheetSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="section-title">{title}</h3>
      {children}
    </section>
  );
}

function WeaponBlock({ weapon }: { weapon: UnitWeapon }) {
  const figures = (
    [
      ["Rng", weapon.range],
      ["Atk", weapon.attacks],
      ["Hit", weapon.hit],
      ["Wnd", weapon.wound],
      ["Rnd", weapon.rend],
      ["Dmg", weapon.damage],
    ] as [string, string | null][]
  ).filter(([label, value]) => label !== "Rng" || value !== null);
  return (
    <li className="plate space-y-2 p-card">
      <p className="text-lg font-semibold">{weapon.name}</p>
      <dl className={`grid gap-1.5 ${figures.length > 5 ? "grid-cols-6" : "grid-cols-5"}`}>
        {figures.map(([label, value]) => (
          <div key={label} className="rounded-control bg-raised px-1 py-1.5 text-center">
            <dt className="text-xs font-semibold text-muted uppercase">{label}</dt>
            <dd className="text-xl font-bold tabular-nums">{value ?? "–"}</dd>
          </div>
        ))}
      </dl>
      {weapon.ability && <p className="text-muted">{weapon.ability}</p>}
    </li>
  );
}

/** Everything the unit data has on one unit, in large type. */
export function UnitSheet({ unit, asOf, onClose }: { unit: TableUnit; asOf: string; onClose: () => void }) {
  const card = unit.card;
  if (!card) return null;
  const ranged = card.weapons.filter((weapon) => weapon.type === "ranged");
  const melee = card.weapons.filter((weapon) => weapon.type === "melee");
  return (
    <Sheet
      testId="unit-sheet"
      title={unit.listName}
      subtitle={
        <>
          {unit.player && `${unit.player} · `}
          <FactionName faction={unit.faction} />
          {unit.reinforced && " · Reinforced"}
        </>
      }
      onClose={onClose}
    >
      <StatBoxes
        stats={[
          ...headlineStats(card),
          ...(card.stats.banishment ? [{ label: "Banish", value: card.stats.banishment }] : []),
        ]}
      />
      {ranged.length > 0 && (
        <SheetSection title="Ranged weapons">
          <ul className="space-y-2">
            {ranged.map((weapon) => (
              <WeaponBlock key={weapon.name} weapon={weapon} />
            ))}
          </ul>
        </SheetSection>
      )}
      {melee.length > 0 && (
        <SheetSection title="Melee weapons">
          <ul className="space-y-2">
            {melee.map((weapon) => (
              <WeaponBlock key={weapon.name} weapon={weapon} />
            ))}
          </ul>
        </SheetSection>
      )}
      {card.abilities.length > 0 && (
        <SheetSection title="Abilities">
          <ul className="space-y-3">
            {card.abilities.map((ability) => (
              <li key={ability.name} className="plate space-y-1 p-card">
                <p className="text-lg font-semibold">{ability.name}</p>
                <p className="text-sm text-muted">
                  {[ability.type, ability.timing, ability.cost].filter(Boolean).join(" · ")}
                </p>
                {ability.declare && <p className="whitespace-pre-line">Declare: {ability.declare}</p>}
                {ability.effect && <p className="whitespace-pre-line">{ability.effect}</p>}
              </li>
            ))}
          </ul>
        </SheetSection>
      )}
      {card.keywords.length > 0 && (
        <SheetSection title="Keywords">
          <p className="flex flex-wrap gap-1.5">
            {card.keywords.map((keyword) => (
              <span key={keyword} className="rounded-chip bg-raised px-2 py-1 text-sm">
                {keyword}
              </span>
            ))}
          </p>
        </SheetSection>
      )}
      <p className="border-t border-line pt-3 text-sm text-muted">
        Unit stats as of {asOf} (current data, which may differ from the rules when this game was played)
      </p>
    </Sheet>
  );
}

/** A battle tactic card's three stages, in large type. */
export function TacticSheet({ card, player, onClose }: { card: TacticCardView; player: string | null; onClose: () => void }) {
  return (
    <Sheet testId="tactic-sheet" title={card.name} subtitle={player ? `${player}'s battle tactic card` : "Battle tactic card"} onClose={onClose}>
      <ol className="space-y-3">
        {card.tactics.map((tactic) => (
          <li key={tactic.tier} className="plate space-y-1 p-card">
            <p className="text-sm font-semibold tracking-wide text-brass uppercase">{TIER_LABELS[tactic.tier]}</p>
            <p className="text-xl font-semibold">{tactic.name}</p>
            <p className="text-lg">{tactic.condition}</p>
          </li>
        ))}
      </ol>
    </Sheet>
  );
}
