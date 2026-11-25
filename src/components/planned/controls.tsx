"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  cancelPlannedAction,
  confirmPlannedAction,
  createPlannedGameAction,
  enterLeagueCodeAction,
  unlockSeatAction,
  updatePlannedDetailsAction,
  type PlannedResult,
} from "@/app/[game]/upcoming/actions";
import { POINTS_LEVELS } from "@/lib/admin/game-input";
import { pickIndex } from "@/lib/fun/plan-roller";
import type { ReferencePlan } from "@/lib/reference/resolve";

export const field = "w-full rounded-control border border-line-strong bg-surface px-2 py-2 text-base";
export const primary = "min-h-11 rounded-control bg-ember px-4 text-sm font-semibold text-on-ember disabled:opacity-50";
export const secondary = "min-h-11 rounded-control border border-line-strong px-4 text-sm font-medium disabled:opacity-50";

export function ErrorText({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-control border border-loss/60 bg-loss/10 px-3 py-2 text-sm">
      {children}
    </p>
  );
}

/** Asks once for the league code. The phone is then remembered for a year. */
export function LeagueCodeForm({ reason = "to plan games, lock lists and enter scores" }: { reason?: string }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      data-testid="league-code-form"
      className="plate space-y-2 p-card"
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const result = await enterLeagueCodeAction(code);
          if (result.ok) {
            setError(null);
            router.refresh();
          } else setError(result.error);
        });
      }}
    >
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Enter the league code {reason}</span>
        <input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          className={field}
        />
      </label>
      <p className="text-xs text-muted">Ask in the group chat if you don&apos;t have it. This phone remembers it.</p>
      {error && <ErrorText>{error}</ErrorText>}
      <button type="submit" className={primary} disabled={pending || !code.trim()}>
        {pending ? "Checking…" : "Use code"}
      </button>
    </form>
  );
}

/** Runs an action and shows its error, or the code form if this phone needs the code again. */
function useAction() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [pending, start] = useTransition();
  const run = <T extends object>(action: () => Promise<PlannedResult<T>>, then?: (result: T) => void) =>
    start(async () => {
      const result = await action();
      if (result.ok) {
        setError(null);
        if (then) then(result);
        else router.refresh();
      } else {
        setError(result.error);
        setNeedsCode(!!result.needsCode);
      }
    });
  const feedback = (
    <>
      {needsCode && <LeagueCodeForm />}
      {error && !needsCode && <ErrorText>{error}</ErrorText>}
    </>
  );
  return { run, pending, feedback, router };
}

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Europe/London" });

function DateAndPoints({
  date,
  points,
  onDate,
  onPoints,
}: {
  date: string;
  points: number;
  onDate: (value: string) => void;
  onPoints: (value: number) => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Date</span>
        <input type="date" required value={date} onChange={(event) => onDate(event.target.value)} className={field} />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Points</span>
        <select value={points} onChange={(event) => onPoints(Number(event.target.value))} className={field}>
          {POINTS_LEVELS.map((level) => (
            <option key={level} value={level}>{level}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function NewPlannedGameForm() {
  const [date, setDate] = useState(today);
  const [points, setPoints] = useState(2000);
  const { run, pending, feedback, router } = useAction();
  return (
    <form
      className="plate space-y-3 p-card"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => createPlannedGameAction(date, points), ({ id }) => router.push(`/aos/upcoming/${id}`));
      }}
    >
      <DateAndPoints date={date} points={points} onDate={setDate} onPoints={setPoints} />
      {feedback}
      <button type="submit" className={primary} disabled={pending || !date}>
        {pending ? "Planning…" : "Plan the game"}
      </button>
    </form>
  );
}

/** Changes the date and points until a list is locked. */
export function DetailsEditor({ id, scheduledOn, pointsLevel }: { id: number; scheduledOn: string; pointsLevel: number }) {
  const [date, setDate] = useState(scheduledOn);
  const [points, setPoints] = useState(pointsLevel);
  const { run, pending, feedback } = useAction();
  const changed = date !== scheduledOn || points !== pointsLevel;
  return (
    <form
      data-testid="planned-details"
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => updatePlannedDetailsAction(id, date, points));
      }}
    >
      <DateAndPoints date={date} points={points} onDate={setDate} onPoints={setPoints} />
      {feedback}
      {changed && (
        <button type="submit" className={secondary} disabled={pending}>
          {pending ? "Saving…" : "Save date and points"}
        </button>
      )}
    </form>
  );
}

export function UnlockButton({ id, seat, seatId }: { id: number; seat: number; seatId: number }) {
  const { run, pending, feedback } = useAction();
  return (
    <div className="space-y-2">
      <button type="button" className={secondary} disabled={pending} onClick={() => run(() => unlockSeatAction(id, seat, seatId))}>
        {pending ? "Unlocking…" : "Unlock to edit"}
      </button>
      {feedback}
    </div>
  );
}

/** Chooses the battleplan, or rolls one, and confirms the game. */
export function PlanPicker({ id, plans, current }: { id: number; plans: ReferencePlan[]; current: number | null }) {
  const [plan, setPlan] = useState<number | null>(current);
  const { run, pending, feedback } = useAction();
  const tables = [...new Set(plans.map((p) => p.tableNumber))].sort((a, b) => a - b);
  const roll = () => {
    const random = () => crypto.getRandomValues(new Uint32Array(1))[0];
    setPlan(plans[pickIndex(plans.length, random)].id);
  };
  return (
    <div className="space-y-3" data-testid="plan-picker">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block min-w-0 flex-1 text-sm">
          <span className="mb-1 block font-medium">Battleplan</span>
          <select value={plan ?? ""} onChange={(event) => setPlan(event.target.value ? Number(event.target.value) : null)} className={field}>
            <option value="">Choose a battleplan</option>
            {tables.map((table) => (
              <optgroup key={table} label={`Table ${table}`}>
                {plans.filter((p) => p.tableNumber === table).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button type="button" className={secondary} onClick={roll}>
          Roll a plan
        </button>
      </div>
      {feedback}
      <button
        type="button"
        className={primary}
        disabled={pending || plan === null || plan === current}
        onClick={() => run(() => confirmPlannedAction(id, plan))}
      >
        {pending ? "Confirming…" : current === null ? "Confirm game" : "Change battleplan"}
      </button>
    </div>
  );
}

export function CancelButton({ id }: { id: number }) {
  const { run, pending, feedback } = useAction();
  return (
    <div className="space-y-2">
      <button
        type="button"
        className={secondary}
        disabled={pending}
        onClick={() => {
          if (window.confirm("Cancel this planned game? Its lists won't be kept.")) run(() => cancelPlannedAction(id));
        }}
      >
        {pending ? "Cancelling…" : "Cancel game"}
      </button>
      {feedback}
    </div>
  );
}

/** A form's submit button that asks first. */
export function ConfirmSubmit({ message, children, className }: { message: string; children: React.ReactNode; className: string }) {
  return (
    <button
      type="submit"
      className={className}
      onClick={(event) => {
        if (!window.confirm(message)) event.preventDefault();
      }}
    >
      {children}
    </button>
  );
}
