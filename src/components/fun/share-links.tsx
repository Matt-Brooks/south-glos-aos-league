"use client";

import { useState, useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

function CopyRow({ label, url, testId }: { label: string; url: string; testId: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <div className="space-y-1">
      <label className="block text-sm font-medium" htmlFor={testId}>{label}</label>
      <div className="flex gap-2">
        <input
          id={testId}
          data-testid={testId}
          readOnly
          value={url}
          onFocus={(event) => event.target.select()}
          className="min-w-0 flex-1 rounded border border-black/20 bg-background px-2 py-2 text-sm dark:border-white/25"
        />
        <button type="button" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`} className="min-h-11 shrink-0 rounded border border-black/20 px-3 text-sm font-medium dark:border-white/25">
          {state === "copied" ? "Copied" : "Copy"}
        </button>
      </div>
      {state === "failed" && <p role="alert" className="text-xs">Couldn&apos;t copy. Select the link and copy it by hand.</p>}
    </div>
  );
}

export function ShareLinks({ pagePath, imagePath, title }: { pagePath: string; imagePath: string; title: string }) {
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const canShare = useSyncExternalStore(noSubscribe, () => typeof navigator.share === "function", () => false);
  const pageUrl = `${origin}${pagePath}`;
  return (
    <div className="space-y-3">
      <CopyRow label="Page link" url={pageUrl} testId="share-page-link" />
      <CopyRow label="Image link" url={`${origin}${imagePath}`} testId="share-image-link" />
      {canShare && (
        <button
          type="button"
          onClick={() => navigator.share({ title, url: pageUrl }).catch(() => {})}
          className="min-h-11 w-full rounded bg-foreground px-4 text-sm font-medium text-background"
        >
          Share
        </button>
      )}
    </div>
  );
}
