"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { FactionName } from "@/components/ui/badge";
import type { AskAnswer, TableUnit } from "@/lib/ask/types";
import { battleRound, type TrackerDef } from "@/lib/planned/progress";
import type { PlannedProgressView } from "@/lib/planned/view";
import type { TacticCardView } from "@/lib/reference/queries";
import { FinishSheet, RoundSheet, type ScoreSeat } from "./round-sheet";
import { Scoreboard } from "./scoreboard";
import { TacticSheet, UnitSheet } from "./sheet";
import { useLiveProgress } from "./use-live-progress";
import { UnitTile } from "./unit-tile";
import { useWakeLock } from "./use-wake-lock";
import { VoiceButton } from "./voice-button";

export interface LiveSeatProps {
  seat: 1 | 2;
  playerId: number | null;
  player: string | null;
  faction: string | null;
  colour: string;
  cards: TacticCardView[];
}

type Open =
  | { kind: "unit"; key: string }
  | { kind: "tactic"; seat: 1 | 2; cardId: number }
  | { kind: "scores" }
  | { kind: "finish" }
  | null;

export type LiveView = "scores" | "units";

function CloseIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7">
      <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function ExpandIcon({ out }: { out: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6">
      <path
        d={out ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The browser's own full screen, offered only where it works (not on iPhone). */
function useFullscreen() {
  const [supported, setSupported] = useState(false);
  const [active, setActive] = useState(false);
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setSupported(Boolean(document.fullscreenEnabled));
    setActive(Boolean(document.fullscreenElement));
    /* eslint-enable react-hooks/set-state-in-effect */
    const onChange = () => setActive(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void document.documentElement.requestFullscreen().catch(() => {});
  };
  return { supported, active, toggle };
}

const iconButton =
  "flex size-14 shrink-0 items-center justify-center rounded-full border border-line-strong bg-raised text-foreground";

function ArmyHeader({ seat, onTactic }: { seat: LiveSeatProps; onTactic: (cardId: number) => void }) {
  return (
    <div className="space-y-3">
      <div>
        <h2 className="font-display text-title leading-none font-bold uppercase">{seat.player ?? `Player ${seat.seat}`}</h2>
        <p className="mt-1 text-lg">
          <FactionName faction={seat.faction} />
        </p>
      </div>
      {seat.cards.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label={`${seat.player ?? `Player ${seat.seat}`}'s battle tactics`} data-testid="live-tactics">
          {seat.cards.map((card) => (
            <li key={card.id}>
              <button
                type="button"
                onClick={() => onTactic(card.id)}
                aria-haspopup="dialog"
                className="flex min-h-12 items-center rounded-control border border-brass/60 bg-brass/15 px-4 text-base font-semibold text-brass"
              >
                {card.name}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-base text-muted">Battle tactics unknown.</p>
      )}
    </div>
  );
}

/**
 * In-game mode: a full-screen view of both revealed armies for a propped-up tablet
 * or phone, with large unit cards, tactic cards and voice questions.
 */
export function LiveTable({
  plannedId,
  exitHref,
  title,
  summary,
  actions,
  notice,
  footer,
  seats,
  units,
  asOf,
  canAsk,
  initialView,
  initialProgress,
  status: initialStatus,
  trackers: trackerDefs,
}: {
  plannedId: number;
  exitHref: string;
  title: string;
  summary: string;
  /** Links such as Submit scores, rendered on the server. */
  actions?: ReactNode;
  /** Shown above the armies, such as the league code form. */
  notice?: ReactNode;
  /** The unit data note and attribution. */
  footer: ReactNode;
  seats: LiveSeatProps[];
  units: TableUnit[];
  asOf: string;
  /** The league code (or an admin session) is present, so scores and counters can change. */
  canAsk: boolean;
  initialView: LiveView;
  initialProgress: PlannedProgressView;
  status: string;
  trackers: TrackerDef[];
}) {
  useWakeLock();
  const [view, setViewState] = useState<LiveView>(initialView);
  const live = useLiveProgress(plannedId, initialProgress, initialStatus, trackerDefs);
  const setView = (next: LiveView) => {
    setViewState(next);
    // Kept in the address, so a reload stays on the same view.
    const url = new URL(window.location.href);
    if (next === "units") url.searchParams.set("view", "units");
    else url.searchParams.delete("view");
    window.history.replaceState(window.history.state, "", url);
  };
  const scoreSeats: ScoreSeat[] = seats.map((seat) => ({
    name: seat.player ?? `Player ${seat.seat}`,
    playerId: seat.playerId,
    colour: seat.colour,
    cards: seat.cards.map((card) => card.name),
  }));
  const router = useRouter();
  const fullscreen = useFullscreen();
  const [activeSeat, setActiveSeat] = useState<1 | 2>(1);
  const [open, setOpen] = useState<Open>(null);
  const [highlighted, setHighlighted] = useState<Set<string>>(new Set());

  const exit = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    router.push(exitHref);
  };

  // The view covers the site, so the page behind it mustn't scroll.
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = previous;
    };
  }, []);

  // Escape leaves in-game mode when no sheet is open (an open sheet handles it first).
  useEffect(() => {
    if (open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement) router.push(exitHref);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, router, exitHref]);

  const onAnswer = (answer: AskAnswer) => {
    setHighlighted(new Set(answer.unitKeys));
    const first = units.find((unit) => unit.key === answer.unitKeys[0]);
    if (!first) return;
    setView("units");
    setActiveSeat(first.seat);
    if (answer.kind === "answer" && answer.unitKeys.length === 1 && first.card) {
      setOpen({ kind: "unit", key: first.key });
      return;
    }
    setOpen(null);
    requestAnimationFrame(() =>
      document.getElementById(`unit-${first.key}`)?.scrollIntoView({ block: "start", behavior: "smooth" }),
    );
  };

  const openUnit = open?.kind === "unit" ? units.find((unit) => unit.key === open.key) : undefined;
  const tacticSeat = open?.kind === "tactic" ? seats.find((seat) => seat.seat === open.seat) : undefined;
  const openCard = open?.kind === "tactic" ? tacticSeat?.cards.find((card) => card.id === open.cardId) : undefined;

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-background" data-testid="live-view">
      <div inert={open !== null}>
        <header className="sticky top-0 z-10 border-b border-line bg-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-2">
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-display text-heading font-bold uppercase">{title}</h1>
              <p className="line-clamp-2 text-sm text-muted" data-testid="live-summary">
                {summary}
              </p>
            </div>
            {actions}
            {fullscreen.supported && (
              <button
                type="button"
                onClick={fullscreen.toggle}
                aria-pressed={fullscreen.active}
                aria-label={fullscreen.active ? "Leave full screen" : "Full screen"}
                className={iconButton}
              >
                <ExpandIcon out={fullscreen.active} />
              </button>
            )}
            <button type="button" onClick={exit} aria-label="Exit in-game mode" data-testid="live-exit" className={iconButton}>
              <CloseIcon />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 px-4 pb-3 sm:mx-auto sm:max-w-md" role="group" aria-label="Show">
            {(["scores", "units"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setView(option)}
                aria-pressed={view === option}
                data-testid={`view-${option}`}
                className={`min-h-14 rounded-control border-2 px-3 text-lg font-semibold ${
                  view === option ? "border-ember bg-raised-2 text-foreground" : "border-line bg-surface text-muted"
                }`}
              >
                {option === "scores" ? "Scores" : "Units"}
              </button>
            ))}
          </div>
          <div
            className={`grid grid-cols-2 gap-2 px-4 pb-3 lg:hidden md:landscape:hidden ${view === "units" ? "" : "hidden"}`}
            role="group"
            aria-label="Show army"
          >
            {seats.map((seat) => (
              <button
                key={seat.seat}
                type="button"
                onClick={() => setActiveSeat(seat.seat)}
                aria-pressed={activeSeat === seat.seat}
                data-testid={`seat-switch-${seat.seat}`}
                className={`min-h-14 truncate rounded-control border-2 px-3 text-lg font-semibold ${
                  activeSeat === seat.seat ? "bg-raised-2 text-foreground" : "border-line bg-surface text-muted"
                }`}
                style={activeSeat === seat.seat ? { borderColor: seat.colour } : undefined}
              >
                {seat.player ?? `Player ${seat.seat}`}
              </button>
            ))}
          </div>
          {live.connection !== "ok" && (
            <p role="status" data-testid="live-connection" className="border-t border-line bg-raised-2 px-4 py-2 text-center text-sm font-medium text-ember-soft">
              {live.connection === "unsaved"
                ? "No connection. Your counter changes are kept on this device and will save when it's back."
                : "No connection. Changes from other devices will show when it's back."}
            </p>
          )}
        </header>

        <div className="space-y-6 px-4 pt-4 pb-40">
          {notice}
          {view === "scores" && (
            <Scoreboard
              progress={live.progress}
              status={live.status}
              seats={scoreSeats}
              defs={trackerDefs}
              canChange={canAsk}
              onTracker={live.setTracker}
              onOpenScores={() => setOpen({ kind: "scores" })}
              onFinish={() => setOpen({ kind: "finish" })}
              onSeeLists={() => setView("units")}
              error={live.error}
            />
          )}
          <div className={`grid gap-6 lg:grid-cols-2 md:landscape:grid-cols-2 ${view === "units" ? "" : "hidden"}`}>
            {seats.map((seat) => (
              <section
                key={seat.seat}
                className={`@container min-w-0 space-y-4 border-t-4 pt-4 ${
                  activeSeat === seat.seat ? "" : "hidden lg:block md:landscape:block"
                }`}
                style={{ borderTopColor: seat.colour }}
                aria-label={seat.player ?? `Player ${seat.seat}`}
                data-testid={`live-seat-${seat.seat}`}
              >
                <ArmyHeader seat={seat} onTactic={(cardId) => setOpen({ kind: "tactic", seat: seat.seat, cardId })} />
                <ul className="grid gap-3 @xl:grid-cols-2">
                  {units
                    .filter((unit) => unit.seat === seat.seat)
                    .map((unit) => (
                      <UnitTile
                        key={unit.key}
                        unit={unit}
                        highlighted={highlighted.has(unit.key)}
                        onOpen={() => setOpen({ kind: "unit", key: unit.key })}
                      />
                    ))}
                </ul>
              </section>
            ))}
          </div>
          {footer}
        </div>
      </div>

      {openUnit && <UnitSheet unit={openUnit} asOf={asOf} onClose={() => setOpen(null)} />}
      {openCard && <TacticSheet card={openCard} player={tacticSeat?.player ?? null} onClose={() => setOpen(null)} />}
      {open?.kind === "scores" && (
        <RoundSheet
          plannedId={plannedId}
          gamePath={exitHref}
          status={live.status}
          progress={live.progress}
          seats={scoreSeats}
          startRound={(() => {
            const round = battleRound(live.progress);
            return round.complete ? 5 : round.round;
          })()}
          onSaved={(progress) => {
            live.setProgress((current) => ({
              ...current,
              ...progress,
              seats: progress.seats.map((seat, index) => ({ ...current.seats[index], ...seat })),
            }));
            void live.refresh();
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === "finish" && (
        <FinishSheet
          plannedId={plannedId}
          progress={live.progress}
          seats={scoreSeats}
          onConflict={live.refresh}
          onClose={() => setOpen(null)}
        />
      )}
      {canAsk && <VoiceButton plannedId={plannedId} onAnswer={onAnswer} />}
    </div>
  );
}
