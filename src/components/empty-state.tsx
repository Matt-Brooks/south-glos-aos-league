import type { ReactNode } from "react";

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div data-testid="empty-state" className="rounded-lg border border-dashed border-black/20 p-6 text-center dark:border-white/25">
      <p className="font-semibold">{title}</p>
      {children && <p className="mt-1 text-sm text-foreground/70">{children}</p>}
    </div>
  );
}

/** A placeholder while a page's data loads. */
export function PageSkeleton({ label }: { label: string }) {
  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-6" role="status" aria-label={`Loading ${label}`}>
      <div className="h-8 w-48 max-w-full animate-pulse rounded bg-black/10 motion-reduce:animate-none dark:bg-white/15" />
      <div className="h-24 animate-pulse rounded-lg bg-black/[.06] motion-reduce:animate-none dark:bg-white/10" />
      <div className="h-48 animate-pulse rounded-lg bg-black/[.06] motion-reduce:animate-none dark:bg-white/10" />
      <span className="sr-only">Loading {label}…</span>
    </div>
  );
}
