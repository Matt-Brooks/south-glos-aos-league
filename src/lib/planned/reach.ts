/**
 * Server actions called from the planned-game pages reject (rather than return a
 * result) when the phone has no signal or the request fails on the way. Left
 * alone, that throws into the error page and loses whatever was on screen.
 * `reach` turns it into an ordinary failed result, so the form keeps its values
 * and shows a message. Safe to import from client components.
 */

export const OFFLINE_ERROR = "Couldn't reach the league site. Check your connection and try again. Nothing you entered has been lost.";

export interface Unreached {
  ok: false;
  error: string;
  needsCode?: boolean;
  /** The request never got an answer: no signal, or the site couldn't be reached. */
  offline: true;
}

export async function reach<R extends { ok: boolean }>(call: () => Promise<R>): Promise<R | Unreached> {
  try {
    return await call();
  } catch {
    return { ok: false, error: OFFLINE_ERROR, offline: true };
  }
}
