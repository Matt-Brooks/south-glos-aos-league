import type { ReactNode } from "react";

/** A section title with an ember rule, an optional note and an optional action. */
export function SectionHeading({
  title,
  note,
  action,
  as: Tag = "h2",
}: {
  title: ReactNode;
  note?: ReactNode;
  action?: ReactNode;
  as?: "h2" | "h3";
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
      <div className="min-w-0 border-l-3 border-ember pl-2.5">
        <Tag className="font-display text-heading font-semibold tracking-wide uppercase">{title}</Tag>
        {note && <p className="text-xs text-muted">{note}</p>}
      </div>
      {action}
    </div>
  );
}
