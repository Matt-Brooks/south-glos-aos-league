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

export function StatsFilterBar({
  path,
  filters,
  handbooks,
}: {
  path: string;
  filters: StatsFilters;
  handbooks: string[];
}) {
  return (
    <div className="space-y-2">
      <nav aria-label="Game mode" className="flex flex-wrap gap-2">
        <Option
          href={statsHref(path, { mode: "standard", handbook: filters.handbook })}
          active={filters.mode === "standard"}
        >
          Standard
        </Option>
        <Option
          href={statsHref(path, { mode: "spearhead", handbook: null })}
          active={filters.mode === "spearhead"}
        >
          Spearhead
        </Option>
      </nav>
      {filters.mode === "standard" ? (
        <nav aria-label="Handbook year" className="flex flex-wrap gap-2">
          <Option
            href={statsHref(path, { mode: "standard", handbook: null })}
            active={filters.handbook === null}
          >
            All years
          </Option>
          {handbooks.map((year) => (
            <Option
              key={year}
              href={statsHref(path, { mode: "standard", handbook: year })}
              active={filters.handbook === year}
            >
              GH {year}
            </Option>
          ))}
        </nav>
      ) : (
        <p className="text-xs text-foreground/70">
          Handbook years don&apos;t apply to Spearhead.
        </p>
      )}
    </div>
  );
}
