"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

export interface StorySlide {
  id: string;
  /** Short name for the progress bar and screen readers, such as "Record". */
  label: string;
  content: ReactNode;
}

const noSubscribe = () => () => {};

/**
 * Season Wrapped as tap-through slides. Before JavaScript loads, and with
 * "Show as a page", every slide shows as an ordinary scrolling page.
 */
export function WrappedStory({ title, slides, accent }: { title: string; slides: StorySlide[]; accent: string }) {
  // False on the server and on the first render, so the page mode is what loads without JavaScript.
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const [asPage, setAsPage] = useState(false);
  const [index, setIndex] = useState(0);
  const story = hydrated && !asPage;
  const last = slides.length - 1;
  const region = useRef<HTMLDivElement>(null);

  const go = useCallback(
    (to: number) => {
      const next = Math.max(0, Math.min(last, to));
      setIndex(next);
      region.current?.querySelector<HTMLElement>(`[data-slide="${next}"] h2`)?.focus({ preventScroll: true });
    },
    [last],
  );

  useEffect(() => {
    if (!story) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      if (event.key === "ArrowRight" || (event.key === " " && !target?.closest("a, button"))) {
        event.preventDefault();
        go(index + 1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        go(index - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [story, index, go]);

  // A tap on the left third goes back and anywhere else goes forward, unless it's on a link or control.
  const onTap = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!story || (event.target as HTMLElement).closest("a, button, input, label, select")) return;
    const box = event.currentTarget.getBoundingClientRect();
    go(event.clientX - box.left < box.width / 3 ? index - 1 : index + 1);
  };

  return (
    <div ref={region} role="region" aria-label={title} data-testid="wrapped-story" data-mode={story ? "story" : "page"}>
      {story && (
        <div className="mb-3 space-y-2">
          <ol className="flex gap-1" aria-label="Slides" data-testid="wrapped-progress">
            {slides.map((slide, i) => (
              <li key={slide.id} className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-label={`Slide ${i + 1}: ${slide.label}`}
                  aria-current={i === index ? "step" : undefined}
                  className="block h-full w-full"
                  style={{ background: i <= index ? accent : undefined }}
                />
              </li>
            ))}
          </ol>
          <div className="flex items-center justify-between text-xs text-muted">
            <span data-testid="wrapped-position" aria-live="polite">
              Slide {index + 1} of {slides.length}: {slides[index].label}
            </span>
            <span className="flex gap-3">
              {index < last && (
                <button type="button" className="underline underline-offset-2" onClick={() => go(last)}>
                  Skip to summary
                </button>
              )}
              <button type="button" className="underline underline-offset-2" onClick={() => setAsPage(true)}>
                Show as a page
              </button>
            </span>
          </div>
        </div>
      )}

      <div onClick={onTap} className={story ? "cursor-pointer select-none" : "space-y-4"}>
        {slides.map((slide, i) => (
          <section
            key={slide.id}
            data-slide={i}
            data-testid={`wrapped-slide-${slide.id}`}
            hidden={story && i !== index}
            aria-label={`Slide ${i + 1} of ${slides.length}: ${slide.label}`}
            className="plate flex min-h-[26rem] flex-col justify-center gap-4 border-t-4 p-card sm:min-h-[30rem]"
            style={{ borderTopColor: accent }}
          >
            {slide.content}
          </section>
        ))}
      </div>

      {story && (
        <div className="mt-3 flex justify-between gap-3">
          <button
            type="button"
            onClick={() => go(index - 1)}
            disabled={index === 0}
            className="min-h-11 rounded-control border border-line-strong px-4 text-sm font-medium disabled:opacity-40"
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => go(index + 1)}
            disabled={index === last}
            className="min-h-11 rounded-control bg-ember px-5 text-sm font-semibold text-on-ember disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
