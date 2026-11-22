"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AOS_ONLY_SECTIONS, gamePath } from "@/lib/game-scope";
import { LinkPending } from "./link-pending";
import { useCurrentGame } from "./use-current-game";

const GAME_LINKS = [
  ["games", "Games"],
  ["stats", "Stats"],
  ["head-to-head", "Head to head"],
  ["armies", "Armies"],
  ["insights", "Insights"],
  ["season", "Season"],
  ["plan-roller", "Plan roller"],
  ["next-matchup", "Next matchup"],
  ["needs-attention", "Needs attention"],
] as const;

const ADMIN_ONLY_SECTIONS: readonly string[] = ["needs-attention"];

export function NavLinks({ admin }: { admin: boolean }) {
  const pathname = usePathname();
  const game = useCurrentGame();
  const links: [string, string][] = [
    ...GAME_LINKS.filter(
      ([section]) =>
        (admin || !ADMIN_ONLY_SECTIONS.includes(section)) &&
        (game === "aos" || !(AOS_ONLY_SECTIONS as readonly string[]).includes(section)),
    ).map(([section, label]): [string, string] => [gamePath(game, `/${section}`), label]),
    ["/admin", "Admin"],
  ];
  return (
    <nav aria-label="Main" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {links.map(([href, label]) => {
        const current = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={`inline-block py-1 ${current ? "font-semibold underline underline-offset-4" : ""}`}
          >
            {label}
            <LinkPending />
          </Link>
        );
      })}
    </nav>
  );
}
