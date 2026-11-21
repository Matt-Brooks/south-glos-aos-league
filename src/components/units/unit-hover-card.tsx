"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, MouseEvent, PointerEvent } from "react";
import { createPortal } from "react-dom";
import { UnitCardBody } from "@/components/units/unit-card-body";
import type { UnitCardProps } from "@/lib/unit-data/card-props";
import type { UnitCardData } from "@/lib/unit-data/queries";

const HOVER_DELAY = 120;
const CLOSE_DELAY = 150;
const LONG_PRESS = 450;
const CARD_WIDTH = 352;

const requests = new Map<number, Promise<UnitCardData>>();

function loadUnit(id: number): Promise<UnitCardData> {
  let request = requests.get(id);
  if (!request) {
    request = fetch(`/api/units/${id}`).then((response) => {
      if (!response.ok) throw new Error("Unit unavailable");
      return response.json() as Promise<UnitCardData>;
    });
    request.catch(() => requests.delete(id));
    requests.set(id, request);
  }
  return request;
}

const prefersSheet = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(max-width: 767px), (pointer: coarse)").matches;

function popoverPosition(anchor: DOMRect): CSSProperties {
  const margin = 8;
  const width = Math.min(CARD_WIDTH, window.innerWidth - margin * 2);
  const left = Math.max(
    margin,
    Math.min(anchor.left, window.innerWidth - width - margin),
  );
  const below = window.innerHeight - anchor.bottom - margin * 2;
  const above = anchor.top - margin * 2;
  return below >= 280 || below >= above
    ? { left, width, top: anchor.bottom + 4, maxHeight: below }
    : { left, width, bottom: window.innerHeight - anchor.top + 4, maxHeight: above };
}

/** A unit name that opens its stats: hover on desktop, a bottom sheet on touch. */
export function UnitHoverCard({
  name,
  card,
}: {
  name: string;
  card: UnitCardProps;
}) {
  const { unitId, asOf, note } = card;
  const [mode, setMode] = useState<"popover" | "sheet" | null>(null);
  const [position, setPosition] = useState<CSSProperties>({});
  const [data, setData] = useState<UnitCardData | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const dialogId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPointer = useRef<string>("");
  const skipClick = useRef(false);

  const clearTimers = useCallback(() => {
    for (const timer of [openTimer, closeTimer, pressTimer]) {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  const show = useCallback(
    (requested: "popover" | "sheet") => {
      clearTimers();
      const next = requested === "sheet" || prefersSheet() ? "sheet" : "popover";
      if (next === "popover" && trigger.current) {
        setPosition(popoverPosition(trigger.current.getBoundingClientRect()));
      }
      setMode(next);
      setStatus((current) => (current === "ready" ? current : "loading"));
      loadUnit(unitId).then(
        (result) => {
          setData(result);
          setStatus("ready");
        },
        () => setStatus("error"),
      );
    },
    [clearTimers, unitId],
  );

  const close = useCallback(() => {
    clearTimers();
    setMode((current) => {
      if (current === "sheet") trigger.current?.focus({ preventScroll: true });
      return null;
    });
  }, [clearTimers]);

  const scheduleClose = useCallback(() => {
    if (openTimer.current) clearTimeout(openTimer.current);
    openTimer.current = null;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      setMode((current) => (current === "popover" ? null : current));
    }, CLOSE_DELAY);
  }, []);

  const keepOpen = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = null;
  };

  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    if (!mode) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onScroll = (event: Event) => {
      if (mode === "popover" && !panel.current?.contains(event.target as Node)) {
        setMode(null);
      }
    };
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    let restoreOverflow: string | null = null;
    if (mode === "sheet") {
      restoreOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      closeButton.current?.focus({ preventScroll: true });
    }
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
      if (restoreOverflow !== null) document.body.style.overflow = restoreOverflow;
    };
  }, [close, mode]);

  const onPointerEnter = (event: PointerEvent) => {
    lastPointer.current = event.pointerType;
    if (event.pointerType !== "mouse") return;
    keepOpen();
    if (mode) return;
    openTimer.current = setTimeout(() => show("popover"), HOVER_DELAY);
  };

  const onPointerLeave = (event: PointerEvent) => {
    if (event.pointerType === "mouse") scheduleClose();
  };

  const onPointerDown = (event: PointerEvent) => {
    lastPointer.current = event.pointerType;
    if (event.pointerType === "mouse") return;
    pressTimer.current = setTimeout(() => {
      skipClick.current = true;
      show("sheet");
    }, LONG_PRESS);
  };

  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };

  const onClick = (event: MouseEvent) => {
    event.stopPropagation();
    if (skipClick.current) {
      skipClick.current = false;
      return;
    }
    show(lastPointer.current === "touch" || lastPointer.current === "pen" ? "sheet" : "popover");
  };

  const body = (
    <UnitCardBody name={name} data={data} status={status} asOf={asOf} note={note} />
  );

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={mode !== null}
        aria-controls={mode ? dialogId : undefined}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onPointerDown={onPointerDown}
        onPointerUp={cancelPress}
        onPointerCancel={cancelPress}
        onPointerMove={(event) => {
          if (event.pointerType !== "mouse" && (Math.abs(event.movementX) > 4 || Math.abs(event.movementY) > 4)) {
            cancelPress();
          }
        }}
        onClick={onClick}
        onContextMenu={(event) => {
          if (lastPointer.current !== "mouse") event.preventDefault();
        }}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible") && lastPointer.current !== "touch" && !mode) {
            show("popover");
          }
        }}
        onBlur={(event) => {
          if (!panel.current?.contains(event.relatedTarget as Node | null)) scheduleClose();
        }}
        className="cursor-help text-left [font:inherit] break-words underline decoration-foreground/40 decoration-dotted underline-offset-2 [-webkit-touch-callout:none]"
      >
        {name}
      </button>

      {mode === "popover" &&
        createPortal(
          <div
            ref={panel}
            id={dialogId}
            role="dialog"
            aria-label={`${name} unit stats`}
            data-testid="unit-card"
            style={position}
            onPointerEnter={keepOpen}
            onPointerLeave={scheduleClose}
            className="fixed z-50 overflow-y-auto rounded-lg border border-black/15 bg-background p-3 text-foreground shadow-xl dark:border-white/20"
          >
            {body}
          </div>,
          document.body,
        )}

      {mode === "sheet" &&
        createPortal(
          <div className="fixed inset-0 z-50">
            <button
              type="button"
              aria-label="Close unit stats"
              tabIndex={-1}
              onClick={close}
              className="absolute inset-0 bg-black/50"
            />
            <div
              ref={panel}
              id={dialogId}
              role="dialog"
              aria-modal="true"
              aria-label={`${name} unit stats`}
              data-testid="unit-card"
              className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-xl bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground shadow-2xl"
            >
              <button
                ref={closeButton}
                type="button"
                onClick={close}
                aria-label="Close"
                className="absolute top-2 right-2 flex size-9 items-center justify-center rounded-full text-lg"
              >
                ×
              </button>
              {body}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
