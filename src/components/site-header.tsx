import Link from "next/link";
import { LogoMark } from "@/components/brand/logo-mark";
import { GameLink, GameSwitch } from "@/components/game-switch";
import { NavLinks } from "@/components/nav-links";
import { SITE_NAME } from "@/lib/site";

export function SiteHeader({ admin, canPlan }: { admin: boolean; canPlan: boolean }) {
  return (
    <header className="border-b border-line bg-surface/90 shadow-plate">
      <div className="mx-auto max-w-6xl space-y-3 px-4 py-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <GameLink className="flex min-w-0 items-center gap-2.5">
            <LogoMark className="h-10 w-10 shrink-0" />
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
