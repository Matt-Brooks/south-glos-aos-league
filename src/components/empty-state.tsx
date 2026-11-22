import type { ReactNode } from "react";

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div data-testid="empty-state" className="rounded-lg border border-dashed border-black/20 p-6 text-center dark:border-white/25">
      <p className="font-semibold">{title}</p>
      {children && <p className="mt-1 text-sm text-foreground/70">{children}</p>}
    </div>
  );
}
