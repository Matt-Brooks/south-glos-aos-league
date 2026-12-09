"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { WHATS_NEW_COOKIE, WHATS_NEW_MAX_AGE, type Release } from "@/lib/whats-new";

/**
 * Shows the newest release notes once. The release counts as seen as soon as
 * the pop-up opens, so closing the tab or reloading doesn't bring it back.
 */
export function WhatsNew({ release }: { release: Release }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    document.cookie = `${WHATS_NEW_COOKIE}=${encodeURIComponent(release.id)}; Max-Age=${WHATS_NEW_MAX_AGE}; Path=/; SameSite=Lax`;
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, [release.id]);

  const close = () => dialog.current?.close();

  return (
    <dialog
      ref={dialog}
      aria-labelledby="whats-new-title"
      data-testid="whats-new"
      // Clicking the backdrop (the dialog itself, outside its content) closes it.
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-card border border-line-strong bg-surface p-0 text-foreground shadow-lift backdrop:bg-background/80"
    >
      <div className="space-y-4 p-card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wide text-ember-soft uppercase">What&apos;s new</p>
            <h2 id="whats-new-title" className="font-display text-title font-semibold tracking-wide uppercase">
              {release.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close what's new"
            className="-mr-2 -mt-1 flex size-11 shrink-0 items-center justify-center rounded-control text-xl text-muted hover:text-foreground"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <ul className="space-y-3">
          {release.items.map((item) => (
            <li key={item.title} className="border-l-3 border-ember pl-3 text-sm">
              <p className="font-semibold">{item.title}</p>
              <p className="text-muted">{item.text}</p>
              {item.href && (
                <Link
                  href={item.href}
                  onClick={close}
                  className="mt-0.5 inline-block text-ember-soft underline underline-offset-2"
                >
                  Take a look
                </Link>
              )}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/whats-new" onClick={close} className="text-sm underline underline-offset-2">
            All updates
          </Link>
          <button
            type="button"
            onClick={close}
            autoFocus
            className="min-h-11 rounded-control bg-ember px-4 py-2 text-sm font-medium text-on-ember"
          >
            Got it
          </button>
        </div>
      </div>
    </dialog>
  );
}
