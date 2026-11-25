import Link from "next/link";
import { GameLink, GameSwitch } from "@/components/game-switch";
import { NavLinks } from "@/components/nav-links";
import { SITE_NAME } from "@/lib/site";

/** An original mark: a flame inside a forged hexagon. */
function ForgeMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 36" className="h-9 w-8 shrink-0">
      <path d="M16 1 31 9.5v17L16 35 1 26.5v-17z" fill="var(--color-raised)" stroke="var(--color-ember)" strokeWidth="1.5" />
      <path
        d="M16.6 7c.7 4.2 5.9 6.6 5.9 12.4A6.6 6.6 0 0 1 16 26a6.6 6.6 0 0 1-6.5-6.6c0-3.2 1.9-4.9 3.2-6.7.5 1.6 1.1 2.5 2.1 3 .5-3 .4-5.9 1.8-8.7z"
        fill="var(--color-ember)"
      />
      <path d="M16.1 16.5c.4 2 2.9 3 2.9 5.6a3 3 0 0 1-6 0c0-1.7 1.1-2.4 1.7-3.3.2.6.5 1 .9 1.2.1-1.2.1-2.4.5-3.5z" fill="var(--color-brass)" />
    </svg>
  );
}

export function SiteHeader({ admin, canPlan }: { admin: boolean; canPlan: boolean }) {
  return (
    <header className="border-b border-line bg-surface/90 shadow-plate">
      <div className="mx-auto max-w-6xl space-y-3 px-4 py-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <GameLink className="flex min-w-0 items-center gap-2.5">
            <ForgeMark />
            <span className="font-display text-xl leading-tight font-bold tracking-wide uppercase">{SITE_NAME}</span>
          </GameLink>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {/* Outside the Main nav, so the navigation order stays as CLAUDE.md sets it. Hidden while a game is planned. */}
            {canPlan && (
            <Link
              href="/aos/upcoming/new"
              data-testid="plan-game-button"
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-control border border-ember px-4 font-display text-base font-semibold tracking-wide whitespace-nowrap text-ember-soft uppercase hover:bg-ember hover:text-on-ember"
            >
              <span aria-hidden="true">+</span> Plan a game
            </Link>
            )}
            <GameSwitch />
          </div>
        </div>
        <NavLinks admin={admin} />
      </div>
    </header>
  );
}
