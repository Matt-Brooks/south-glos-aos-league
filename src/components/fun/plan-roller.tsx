"use client";

import { useState } from "react";
import { ConfidenceBadge } from "@/components/confidence-badge";
import { SampleSize } from "@/components/sample-size";
import { rollPlan, rollPool, type PlanStatus, type YearPlans } from "@/lib/fun/plan-roller";

const secureUint32 = () => crypto.getRandomValues(new Uint32Array(1))[0];

function PlanGroup({ title, plans, testId }: { title: string; plans: PlanStatus[]; testId: string }) {
  return (
    <section className="space-y-1" data-testid={testId}>
      <h3 className="text-sm font-semibold">{title} ({plans.length})</h3>
      {plans.length === 0 ? (
        <p className="text-sm text-foreground/70">None.</p>
      ) : (
        <ul className="divide-y divide-black/10 text-sm dark:divide-white/15">
          {plans.map((plan) => (
            <li key={plan.name} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
              <span className="min-w-0 break-words">{plan.name}</span>
              {plan.status === "played" && <SampleSize n={plan.confirmedGames} compact />}
              {plan.status === "possibly" && (
                <span className="flex items-center gap-1 text-xs text-foreground/70">
                  {plan.possibleGames} possible
                  {plan.possibleConfidence && (
                    <ConfidenceBadge confidence={plan.possibleConfidence} label={`${plan.name} match`} />
                  )}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PlanRoller({ years }: { years: YearPlans[] }) {
  const [yearName, setYearName] = useState(years[years.length - 1]?.year ?? "");
  const [skipPlayed, setSkipPlayed] = useState(true);
  const [rolled, setRolled] = useState<PlanStatus | null>(null);
  const [rolls, setRolls] = useState(0);
  const current = years.find((y) => y.year === yearName);

  if (!current) return <p className="text-sm text-foreground/70">No battleplans have been added yet.</p>;

  const pool = rollPool(current.plans, skipPlayed);
  const byStatus = (status: PlanStatus["status"]) => current.plans.filter((p) => p.status === status);

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Handbook year</span>
          <select
            value={yearName}
            onChange={(event) => {
              setYearName(event.target.value);
              setRolled(null);
            }}
            className="w-full rounded border border-black/20 bg-background px-2 py-2 text-base dark:border-white/25"
          >
            {years.map((y) => <option key={y.year} value={y.year}>{y.year}</option>)}
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5"
            checked={skipPlayed}
            onChange={(event) => {
              setSkipPlayed(event.target.checked);
              setRolled(null);
            }}
          />
          Skip plans already played or possibly played
        </label>
        <button
          type="button"
          disabled={pool.length === 0}
          onClick={() => {
            setRolled(rollPlan(pool, secureUint32));
            setRolls((n) => n + 1);
          }}
          className="min-h-12 w-full rounded bg-foreground px-4 font-semibold text-background disabled:opacity-50"
        >
          {rolled ? "Roll again" : "Roll a battleplan"}
        </button>
        <p className="text-xs text-foreground/70" data-testid="roll-pool">
          Rolling from {pool.length} of {current.plans.length} plans for {current.year}.
        </p>
        {pool.length === 0 && (
          <p role="status" className="text-sm">
            Every plan for {current.year} has been played or possibly played. Untick the box to roll
            from all of them.
          </p>
        )}
        <div aria-live="polite">
          {rolled && (
            <div key={rolls} data-testid="rolled-plan" className="rounded-lg border-2 border-foreground p-4 text-center">
              <p className="text-xs text-foreground/70">Your battleplan</p>
              <p className="text-2xl font-bold break-words">{rolled.name}</p>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-4 border-t border-black/10 pt-4 dark:border-white/15">
        <h2 className="text-lg font-semibold">Plan tracker</h2>
        {current.unknownPlanGames > 0 && (
          <p className="text-xs text-foreground/70" data-testid="unknown-plan-note">
            {current.unknownPlanGames} of {current.games} games this year have no known plan, so a plan
            listed as not yet played may still have been used in one of them.
          </p>
        )}
        <PlanGroup title="Not yet played" plans={byStatus("unplayed")} testId="plans-unplayed" />
        <PlanGroup title="Possibly played" plans={byStatus("possibly")} testId="plans-possibly" />
        <PlanGroup title="Played" plans={byStatus("played")} testId="plans-played" />
      </div>
    </div>
  );
}
