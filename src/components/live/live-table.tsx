"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { askTableAction } from "@/app/[game]/upcoming/actions";
import { UnitCardBody } from "@/components/units/unit-card-body";
import { keywordWard } from "@/lib/ask/rules";
import { MAX_QUESTION_LENGTH, type AskAnswer, type TableUnit } from "@/lib/ask/types";
import { useWakeLock } from "./use-wake-lock";

export interface LiveSeatProps {
  seat: 1 | 2;
  colour: string;
  /** Player, faction and tactic cards, rendered on the server. */
  header: ReactNode;
}

interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  const scope = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

const READ_ALOUD_KEY = "live_read_aloud";

function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-GB";
  window.speechSynthesis.speak(utterance);
}

function MicIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-7 w-7">
      <rect x="8" y="2" width="8" height="13" rx="4" fill="currentColor" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function AskBar({ plannedId, onAnswer }: { plannedId: number; onAnswer: (answer: AskAnswer) => void }) {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AskAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const [readAloud, setReadAloud] = useState(false);
  const [pending, start] = useTransition();
  const recognition = useRef<Recognition | null>(null);

  useEffect(() => {
    // Only known in the browser, so read after the first render.
    /* eslint-disable react-hooks/set-state-in-effect */
    setCanListen(recognitionClass() !== null);
    setReadAloud(localStorage.getItem(READ_ALOUD_KEY) === "1");
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => recognition.current?.stop();
  }, []);

  const ask = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    start(async () => {
      const result = await askTableAction(plannedId, trimmed);
      if (result.ok) {
        setError(null);
        setAnswer(result.answer);
        onAnswer(result.answer);
        if (readAloud) speak(result.answer.text);
      } else {
        setError(result.error);
        if (result.needsCode) router.refresh();
      }
    });
  };

  const listen = () => {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Class = recognitionClass();
    if (!Class) return;
    const heard = new Class();
    heard.lang = "en-GB";
    heard.interimResults = true;
    heard.continuous = false;
    heard.maxAlternatives = 1;
    heard.onresult = (event) => {
      let text = "";
      let final = false;
      for (let i = 0; i < event.results.length; i++) {
        text += event.results[i][0].transcript;
        final = event.results[i].isFinal;
      }
      setQuestion(text);
      if (final) ask(text);
    };
    heard.onerror = (event) => {
      setError(
        event.error === "not-allowed" || event.error === "service-not-allowed"
          ? "The microphone is blocked. Allow it in the browser, or type the question."
          : event.error === "no-speech"
            ? "I didn't hear anything. Try again."
            : "Listening stopped. Try again, or type the question.",
      );
    };
    heard.onend = () => setListening(false);
    recognition.current = heard;
    setError(null);
    setQuestion("");
    setListening(true);
    heard.start();
  };

  return (
    <section
      aria-label="Ask about a unit"
      className="plate sticky top-2 z-10 space-y-3 p-card"
      data-testid="ask-bar"
    >
      <form
        className="flex items-stretch gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          ask(question);
        }}
      >
        {canListen && (
          <button
            type="button"
            onClick={listen}
            aria-pressed={listening}
            aria-label={listening ? "Stop listening" : "Ask by voice"}
            data-testid="mic-button"
            className={`flex min-h-14 min-w-14 items-center justify-center rounded-control ${
              listening ? "animate-pulse bg-loss text-foreground motion-reduce:animate-none" : "bg-ember text-on-ember"
            }`}
          >
            <MicIcon />
          </button>
        )}
        <label className="min-w-0 flex-1">
          <span className="sr-only">Question</span>
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            maxLength={MAX_QUESTION_LENGTH}
            placeholder={listening ? "Listening…" : "What's the save on the Liberators?"}
            className="h-full min-h-14 w-full rounded-control border border-line-strong bg-raised px-3 text-lg"
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="min-h-14 rounded-control border border-line-strong px-4 font-semibold disabled:opacity-60"
        >
          Ask
        </button>
      </form>

      {pending && <p className="text-sm text-muted">Looking that up…</p>}
      {error && (
        <p role="alert" className="text-sm text-loss">
          {error}
        </p>
      )}
      {answer && !pending && (
        <p
          role="status"
          data-testid="ask-answer"
          data-kind={answer.kind}
          className={`rounded-control border-l-4 bg-raised px-3 py-2 text-lg ${answer.kind === "answer" ? "border-ember" : "border-brass"}`}
        >
          {answer.text}
        </p>
      )}

      <label className="flex items-center gap-2 text-sm text-muted">
        <input
          type="checkbox"
          checked={readAloud}
          onChange={(event) => {
            setReadAloud(event.target.checked);
            localStorage.setItem(READ_ALOUD_KEY, event.target.checked ? "1" : "0");
            if (!event.target.checked && "speechSynthesis" in window) window.speechSynthesis.cancel();
          }}
        />
        Read answers aloud
      </label>
    </section>
  );
}

function UnitTile({
  unit,
  open,
  highlighted,
  asOf,
  onToggle,
}: {
  unit: TableUnit;
  open: boolean;
  highlighted: boolean;
  asOf: string;
  onToggle: () => void;
}) {
  const ward = unit.card ? keywordWard(unit.card) : null;
  return (
    <li
      id={`unit-${unit.key}`}
      data-testid="live-unit"
      data-highlighted={highlighted ? "true" : undefined}
      className={`plate scroll-mt-48 ${highlighted ? "ring-2 ring-ember" : ""}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-14 w-full items-center justify-between gap-3 px-3 py-2 text-left"
      >
        <span className="min-w-0 font-semibold">
          {unit.listName}
          {unit.reinforced && <span className="ml-2 text-xs font-normal text-muted">Reinforced</span>}
        </span>
        {unit.card && (
          <span className="flex shrink-0 gap-2 text-sm tabular-nums">
            {unit.card.stats.save && (
              <span className="rounded-chip bg-raised px-2 py-0.5">
                <span className="text-muted">Save </span>
                {unit.card.stats.save}
              </span>
            )}
            {ward && (
              <span className="rounded-chip bg-raised px-2 py-0.5">
                <span className="text-muted">Ward </span>
                {ward}
              </span>
            )}
          </span>
        )}
      </button>
      {open && (
        <div className="border-t border-line px-3 py-2">
          {unit.card ? (
            <UnitCardBody name={unit.listName} data={unit.card} status="ready" asOf={asOf} note={null} />
          ) : (
            <p className="text-sm text-muted">There&apos;s no unit data for this unit yet.</p>
          )}
        </div>
      )}
    </li>
  );
}

export function LiveTable({
  plannedId,
  seats,
  units,
  asOf,
  canAsk,
}: {
  plannedId: number;
  seats: LiveSeatProps[];
  units: TableUnit[];
  asOf: string;
  canAsk: boolean;
}) {
  useWakeLock();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [highlighted, setHighlighted] = useState<Set<string>>(new Set());

  const onAnswer = (answer: AskAnswer) => {
    setHighlighted(new Set(answer.unitKeys));
    if (answer.unitKeys.length === 0) return;
    if (answer.kind !== "ambiguous") setOpen((current) => new Set([...current, ...answer.unitKeys]));
    requestAnimationFrame(() =>
      document.getElementById(`unit-${answer.unitKeys[0]}`)?.scrollIntoView({ block: "start", behavior: "smooth" }),
    );
  };

  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div className="space-y-4">
      {canAsk && <AskBar plannedId={plannedId} onAnswer={onAnswer} />}
      <div className="grid gap-4 lg:grid-cols-2 md:landscape:grid-cols-2">
        {seats.map((seat) => (
          <section
            key={seat.seat}
            className="min-w-0 space-y-3 border-t-3 pt-3"
            style={{ borderTopColor: seat.colour }}
            data-testid={`live-seat-${seat.seat}`}
          >
            {seat.header}
            <ul className="space-y-2">
              {units
                .filter((unit) => unit.seat === seat.seat)
                .map((unit) => (
                  <UnitTile
                    key={unit.key}
                    unit={unit}
                    open={open.has(unit.key)}
                    highlighted={highlighted.has(unit.key)}
                    asOf={asOf}
                    onToggle={() => toggle(unit.key)}
                  />
                ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
