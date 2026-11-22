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
    <nav aria-label="Game" data-testid="game-switch" className="grid shrink-0 grid-cols-2 rounded-control border border-line-strong bg-background p-0.5 sm:inline-grid">
      {LEAGUE_GAMES.map((game) => {
        const active = game === current;
        return (
          <Link
            key={game}
            href={switchTarget(pathname, game)}
            onClick={() => rememberGame(game)}
            aria-current={active ? "true" : undefined}
            className={`inline-flex min-h-10 items-center justify-center rounded-chip px-3 font-display text-base font-semibold tracking-wide whitespace-nowrap uppercase sm:px-4 ${
              active ? "bg-ember text-on-ember shadow-ember" : "text-muted hover:text-foreground"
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
