"use client";

import { useState, useSyncExternalStore } from "react";
import { plannedShareText, whatsAppHref, type ShareDetails } from "@/lib/planned/share";
import { primary, secondary } from "./controls";

const noSubscribe = () => () => {};

/** Shares a revealed game to WhatsApp: the game, battleplan and both lists. */
export function WhatsAppShare({ details, path }: { details: ShareDetails; path: string }) {
  const origin = useSyncExternalStore(noSubscribe, () => window.location.origin, () => "");
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const text = plannedShareText(details, `${origin}${path}`);
  return (
    <div className="space-y-2" data-testid="whatsapp-share">
      <div className="flex flex-wrap gap-2">
        <a href={whatsAppHref(text)} target="_blank" rel="noopener noreferrer" className={`${primary} inline-flex items-center`}>
          Share to WhatsApp
        </a>
        <button
          type="button"
          className={secondary}
          onClick={() =>
            navigator.clipboard.writeText(text).then(
              () => setCopied("copied"),
              () => setCopied("failed"),
            )
          }
        >
          {copied === "copied" ? "Copied" : "Copy message"}
        </button>
      </div>
      {copied === "failed" && <p role="alert" className="text-xs">Couldn&apos;t copy. Use Share to WhatsApp instead.</p>}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Preview the message</summary>
        <pre className="mt-2 max-h-72 overflow-auto rounded-control bg-raised p-3 text-xs whitespace-pre-wrap" data-testid="whatsapp-text">
          {text}
        </pre>
      </details>
    </div>
  );
}
