"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { GAME_COOKIE, gameFromPath, parseGame, type LeagueGame } from "@/lib/game-scope";

const CHANGED = "league-game-changed";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  return () => window.removeEventListener(CHANGED, onChange);
}

function readCookie(): LeagueGame {
  const entry = document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${GAME_COOKIE}=`));
  return parseGame(entry?.slice(GAME_COOKIE.length + 1)) ?? "aos";
}

export function rememberGame(game: LeagueGame) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${GAME_COOKIE}=${game}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  window.dispatchEvent(new Event(CHANGED));
}

/** The game in the URL, or the remembered one on pages outside a game. */
export function useCurrentGame(): LeagueGame {
  const fromPath = gameFromPath(usePathname());
  const remembered = useSyncExternalStore(subscribe, readCookie, () => "aos" as const);
  return fromPath ?? remembered;
}
