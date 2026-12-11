/** The browser's speech recognition and synthesis, typed for the parts in-game mode uses. */

/** One result: the recogniser's guesses at the words, best first. */
interface RecognitionResult extends ArrayLike<{ transcript: string }> {
  isFinal: boolean;
}

/** How many guesses to ask the recogniser for. The server takes up to `MAX_GUESSES`. */
export const RECOGNITION_GUESSES = 5;

/**
 * The whole question as up to `RECOGNITION_GUESSES` guesses, best first: earlier
 * results as their best guess, then each guess at the last one.
 */
export function guessesFrom(results: ArrayLike<RecognitionResult>): string[] {
  if (results.length === 0) return [];
  let start = "";
  for (let i = 0; i < results.length - 1; i++) start += results[i][0]?.transcript ?? "";
  const last = results[results.length - 1];
  const guesses: string[] = [];
  for (let j = 0; j < Math.min(last.length, RECOGNITION_GUESSES); j++) {
    const text = (start + (last[j]?.transcript ?? "")).trim();
    if (text && !guesses.includes(text)) guesses.push(text);
  }
  return guesses;
}

export interface Recognition {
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

export function recognitionClass(): RecognitionClass | null {
  const scope = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "en-GB";
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}

/** "0" means muted. Answers are read aloud unless this device muted them. */
export const READ_ALOUD_KEY = "live_read_aloud";
