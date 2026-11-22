"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GAME_LABELS, LEAGUE_GAMES, gamePath, switchTarget } from "@/lib/game-scope";
import { LinkPending } from "./link-pending";
import { rememberGame, useCurrentGame } from "./use-current-game";

export function GameSwitch() {
  const pathname = usePathname();
  const current = useCurrentGame();
  return (
    <nav aria-label="Game" data-testid="game-switch" className="grid grid-cols-2 rounded-lg border border-foreground p-0.5 sm:inline-grid">
      {LEAGUE_GAMES.map((game) => {
        const active = game === current;
        return (
          <Link
            key={game}
            href={switchTarget(pathname, game)}
            onClick={() => rememberGame(game)}
            aria-current={active ? "true" : undefined}
            className={`inline-flex min-h-10 items-center justify-center rounded-md px-4 text-sm font-semibold ${
              active ? "bg-foreground text-background" : ""
            }`}
          >
            {GAME_LABELS[game]}
            <LinkPending />
          </Link>
        );
      })}
    </nav>
  );
}

/** A link inside the current game, for pages shared by both games. */
export function GameLink({
  path = "",
  className,
  children,
}: {
  path?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const game = useCurrentGame();
  return (
    <Link href={gamePath(game, path)} className={className}>
      {children}
    </Link>
  );
}
