"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { askTableAction } from "@/app/[game]/upcoming/actions";
import type { AskAnswer } from "@/lib/ask/types";
import { READ_ALOUD_KEY, RECOGNITION_GUESSES, guessesFrom, recognitionClass, speak, stopSpeaking, type Recognition } from "./speech";
import { reach } from "@/lib/planned/reach";

function MicIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-9">
      <rect x="8" y="2" width="8" height="13" rx="4" fill="currentColor" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v4M8 22h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6">
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      {muted ? (
        <path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      ) : (
        <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      )}
    </svg>
  );
}

/** What the bubble above the mic shows. */
type Bubble =
  | { kind: "heard"; text: string }
  | { kind: "pending"; text: string }
  | { kind: "answer"; answer: AskAnswer }
  | { kind: "error"; text: string };

/**
 * The floating mic: questions are asked by voice only, and answers are shown in a
 * bubble and read aloud unless this device muted them.
 */
export function VoiceButton({ plannedId, onAnswer }: { plannedId: number; onAnswer: (answer: AskAnswer) => void }) {
  const router = useRouter();
  // Null until the browser has been checked, so nothing flashes on the first render.
  const [canListen, setCanListen] = useState<boolean | null>(null);
  const [listening, setListening] = useState(false);
  const [readAloud, setReadAloud] = useState(true);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [, start] = useTransition();
  const recognition = useRef<Recognition | null>(null);
  const readAloudRef = useRef(true);

  useEffect(() => {
    // Only known in the browser, so read after the first render.
    const muted = localStorage.getItem(READ_ALOUD_KEY) === "0";
    readAloudRef.current = !muted;
    /* eslint-disable react-hooks/set-state-in-effect */
    setCanListen(recognitionClass() !== null);
    setReadAloud(!muted);
    /* eslint-enable react-hooks/set-state-in-effect */
    return () => {
      recognition.current?.stop();
      stopSpeaking();
    };
  }, []);

  /** `guesses` are the recogniser's guesses at one question, best first. */
  const ask = (guesses: string[]) => {
    const [question] = guesses;
    if (!question) return;
    setBubble({ kind: "pending", text: question });
    start(async () => {
      const result = await reach(() => askTableAction(plannedId, guesses));
      if (result.ok) {
        setBubble({ kind: "answer", answer: result.answer });
        onAnswer(result.answer);
        if (readAloudRef.current) speak(result.answer.text);
      } else {
        setBubble({ kind: "error", text: result.error });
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
    // Stop talking first, so the tablet doesn't hear its own answer.
    stopSpeaking();
    const heard = new Class();
    heard.lang = "en-GB";
    heard.interimResults = true;
    heard.continuous = false;
    heard.maxAlternatives = RECOGNITION_GUESSES;
    heard.onresult = (event) => {
      const guesses = guessesFrom(event.results);
      const final = event.results.length > 0 && event.results[event.results.length - 1].isFinal;
      if (final) ask(guesses);
      else setBubble({ kind: "heard", text: guesses[0] ?? "" });
    };
    heard.onerror = (event) => {
      setBubble({
        kind: "error",
        text:
          event.error === "not-allowed" || event.error === "service-not-allowed"
            ? "The microphone is blocked. Allow it for this site in the browser settings."
            : event.error === "no-speech"
              ? "I didn't hear anything. Tap the mic and try again."
              : "Listening stopped. Tap the mic and try again.",
      });
    };
    heard.onend = () => setListening(false);
    recognition.current = heard;
    setBubble({ kind: "heard", text: "" });
    setListening(true);
    heard.start();
  };

  const toggleReadAloud = () => {
    const next = !readAloud;
    setReadAloud(next);
    readAloudRef.current = next;
    localStorage.setItem(READ_ALOUD_KEY, next ? "1" : "0");
    if (!next) stopSpeaking();
  };

  if (canListen === null) return null;

  if (!canListen) {
    return (
      <p
        data-testid="voice-unsupported"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] rounded-card border border-line-strong bg-raised px-4 py-3 text-center text-base shadow-lift"
      >
        Voice questions need Chrome, Edge or Safari. The unit cards still work here.
      </p>
    );
  }

  return (
    <div
      data-testid="voice"
      className="pointer-events-none fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-[60] flex max-w-[min(32rem,calc(100vw-2rem))] flex-col items-end gap-3"
    >
      {bubble && (
        <div
          role="status"
          className={`pointer-events-auto flex items-start gap-2 rounded-card border-l-4 bg-raised py-3 pr-2 pl-4 text-lg shadow-lift ${
            bubble.kind === "error"
              ? "border-loss"
              : bubble.kind === "answer" && bubble.answer.kind === "answer"
                ? "border-ember"
                : bubble.kind === "answer"
                  ? "border-brass"
                  : "border-line-strong"
          }`}
        >
          <p className="min-w-0 flex-1">
            {bubble.kind === "heard" && <span className="text-muted">{bubble.text ? `“${bubble.text}”` : "Listening…"}</span>}
            {bubble.kind === "pending" && <span className="text-muted">“{bubble.text}”…</span>}
            {bubble.kind === "answer" && (
              <span data-testid="ask-answer" data-kind={bubble.answer.kind}>
                {bubble.answer.text}
              </span>
            )}
            {bubble.kind === "error" && (
              <span role="alert" className="text-loss">
                {bubble.text}
              </span>
            )}
          </p>
          {!listening && (
            <button
              type="button"
              onClick={() => {
                setBubble(null);
                stopSpeaking();
              }}
              aria-label="Dismiss answer"
              className="flex size-10 shrink-0 items-center justify-center rounded-control text-2xl text-muted hover:text-foreground"
            >
              ×
            </button>
          )}
        </div>
      )}
      <div className="pointer-events-auto flex items-center gap-3">
        <button
          type="button"
          onClick={toggleReadAloud}
          aria-pressed={!readAloud}
          aria-label={readAloud ? "Mute spoken answers" : "Read answers aloud"}
          data-testid="read-aloud"
          className="flex size-14 items-center justify-center rounded-full border border-line-strong bg-raised text-foreground shadow-lift"
        >
          <SpeakerIcon muted={!readAloud} />
        </button>
        <button
          type="button"
          onClick={listen}
          aria-pressed={listening}
          aria-label={listening ? "Stop listening" : "Ask by voice"}
          data-testid="mic-button"
          className={`flex size-20 items-center justify-center rounded-full shadow-ember ${
            listening ? "animate-pulse bg-loss text-foreground motion-reduce:animate-none" : "bg-ember text-on-ember"
          }`}
        >
          <MicIcon />
        </button>
      </div>
    </div>
  );
}
