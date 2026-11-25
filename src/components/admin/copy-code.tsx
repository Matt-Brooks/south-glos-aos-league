"use client";

import { useState } from "react";

/** Shows a value with a button that copies it. */
export function CopyCode({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code data-testid="league-code-value" className="rounded-control border border-line-strong bg-raised px-3 py-2 font-display text-heading tracking-wide break-all">
        {value}
      </code>
      <button
        type="button"
        aria-label={`Copy ${label}`}
        className="min-h-11 rounded-control border border-line-strong px-3 text-sm font-medium"
        onClick={() =>
          navigator.clipboard.writeText(value).then(
            () => setState("copied"),
            () => setState("failed"),
          )
        }
      >
        {state === "copied" ? "Copied" : "Copy"}
      </button>
      {state === "failed" && <p role="alert" className="text-xs">Couldn&apos;t copy. Select the code and copy it by hand.</p>}
    </div>
  );
}
