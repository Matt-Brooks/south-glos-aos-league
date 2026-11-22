import Link from "next/link";
import { LinkPending } from "@/components/link-pending";
import { statsHref, type StatsFilters } from "@/lib/stats/scope";

function Option({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`rounded-full border px-3 py-1.5 text-sm ${
        active
          ? "border-foreground bg-foreground text-background"
          : "border-black/20 dark:border-white/25"
      }`}
    >
      {children}
      <LinkPending />
    </Link>
  );
}

/** Handbook years only exist in Age of Sigmar. The game is set in the header. */
export function StatsFilterBar({
  path,
  filters,
  handbooks,
}: {
  path: string;
  filters: StatsFilters;
  handbooks: string[];
}) {
  if (filters.game !== "aos" || handbooks.length === 0) return null;
  return (
    <nav aria-label="Handbook year" className="flex flex-wrap gap-2">
      <Option href={statsHref(path, { ...filters, handbook: null })} active={filters.handbook === null}>
        All years
      </Option>
      {handbooks.map((year) => (
        <Option
          key={year}
          href={statsHref(path, { ...filters, handbook: year })}
          active={filters.handbook === year}
        >
          GH {year}
        </Option>
      ))}
    </nav>
  );
}
