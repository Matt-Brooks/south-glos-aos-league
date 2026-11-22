"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkPending } from "./link-pending";

const LINKS = [
  ["/games", "Games"],
  ["/stats", "Stats"],
  ["/head-to-head", "Head to head"],
  ["/armies", "Armies"],
  ["/insights", "Insights"],
  ["/season", "Season"],
  ["/plan-roller", "Plan roller"],
  ["/next-matchup", "Next matchup"],
  ["/needs-attention", "Needs attention"],
  ["/admin", "Admin"],
] as const;

export function NavLinks() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {LINKS.map(([href, label]) => {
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
