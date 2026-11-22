import type { Confidence } from "@/import/types";

const styles: Record<Confidence, string> = {
  High: "bg-win/15 text-win  ",
  Medium: "bg-brass/15 text-brass  ",
  Low: "bg-ember/15 text-ember-soft  ",
  None: "bg-raised-2 text-foreground ",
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
        className={`${pill} ${styles[confidence]} cursor-pointer list-none after:ml-1 after:content-['ⓘ'] [&::-webkit-details-marker]:hidden`}
      >
        {confidence}
      </summary>
      <p className="mt-1 rounded bg-raised p-2 text-xs font-normal break-words whitespace-normal">
        {note}
      </p>
    </details>
  );
}
