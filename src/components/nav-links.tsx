"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AOS_ONLY_SECTIONS, gamePath } from "@/lib/game-scope";
import { LinkPending } from "./link-pending";
import { useCurrentGame } from "./use-current-game";

/**
 * Tracking and insights first. Competitive pages come last, and season,
 * armies and the fun tools are linked from Insights rather than the bar.
 */
export const GAME_LINKS = [
  ["games", "Games"],
  ["lists", "Lists"],
  ["units", "Units"],
  ["insights", "Insights"],
  ["factions", "Factions"],
  ["players", "Players"],
  ["head-to-head", "Head to head"],
] as const;

export function NavLinks({ admin }: { admin: boolean }) {
  const pathname = usePathname();
  const game = useCurrentGame();
  const links: [string, string][] = [
    ...GAME_LINKS.filter(
      ([section]) => game === "aos" || !(AOS_ONLY_SECTIONS as readonly string[]).includes(section),
    ).map(([section, label]): [string, string] => [gamePath(game, `/${section}`), label]),
    ...(admin ? [["/admin", "Admin"] as [string, string]] : []),
  ];
  return (
    <nav aria-label="Main" className="-mx-4 flex gap-x-4 overflow-x-auto px-4 text-sm [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">
      {links.map(([href, label]) => {
        const current = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={`inline-block shrink-0 border-b-2 py-1.5 whitespace-nowrap ${current ? "border-ember font-semibold text-foreground" : "border-transparent text-muted hover:border-line-strong hover:text-foreground"}`}
          >
            {label}
            <LinkPending />
          </Link>
        );
      })}
    </nav>
  );
}
