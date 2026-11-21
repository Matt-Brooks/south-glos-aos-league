import type { Confidence } from "@/import/types";

const styles: Record<Confidence, string> = {
  High: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100",
  Medium: "bg-yellow-100 text-yellow-900 dark:bg-yellow-900/50 dark:text-yellow-100",
  Low: "bg-orange-100 text-orange-900 dark:bg-orange-900/50 dark:text-orange-100",
  None: "bg-black/10 text-foreground dark:bg-white/15",
};

const pill = "inline-block rounded px-1.5 py-0.5 text-xs font-medium";

/** Shows a confidence level. If there is a note, tapping reveals it. */
export function ConfidenceBadge({
  confidence,
  note,
  label,
}: {
  confidence: Confidence;
  note?: string | null;
  /** What the confidence is about, for screen readers. */
  label: string;
}) {
  const name = `${label} confidence: ${confidence}`;
  if (!note) {
    return (
      <span aria-label={name} className={`${pill} ${styles[confidence]}`}>
        {confidence}
      </span>
    );
  }
  return (
    <details className="inline-block max-w-full align-top">
      <summary
        aria-label={`${name}. Show note`}
        className={`${pill} ${styles[confidence]} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}
      >
        {confidence} <span aria-hidden="true">ⓘ</span>
      </summary>
      <p className="mt-1 rounded bg-black/[.05] p-2 text-xs font-normal break-words whitespace-normal dark:bg-white/10">
        {note}
      </p>
    </details>
  );
}
