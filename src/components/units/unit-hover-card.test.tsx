// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UnitHoverCard } from "@/components/units/unit-hover-card";
import { UnitLabel } from "@/components/units/unit-label";
import { buildUnitIndex } from "@/lib/unit-data/matching";
import type { UnitCardData } from "@/lib/unit-data/queries";

const data: UnitCardData = {
  id: 7,
  name: "Test Gargant",
  faction: "Sons of Behemat",
  stats: { move: "8\"", health: "20", save: "4+", control: "5", banishment: null },
  weapons: [
    { name: "Test Club", type: "melee", range: null, attacks: "4", hit: "3+", wound: "2+", rend: "2", damage: "4", ability: "Crit" },
    { name: "Test Rock", type: "ranged", range: "12\"", attacks: "1", hit: "4+", wound: "3+", rend: null, damage: "3", ability: null },
  ],
  abilities: [{ name: "Test Stomp", type: "Activated", timing: "Any Combat Phase", cost: null, declare: "Pick a unit.", effect: "Placeholder effect.", keywords: null }],
  keywords: ["MONSTER", "TEST"],
};

let nextId = 100;
const card = (over: Partial<{ note: { listPoints: number; currentPoints: number } | null }> = {}) => ({
  // A new id per test, because loaded units are cached.
  unitId: nextId++,
  asOf: "18 Nov 2026",
  note: null,
  ...over,
});

const FOOTER = "Unit stats as of 18 Nov 2026 (current data, which may differ from the rules when this game was played)";

function setScreen(isPhone: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: isPhone }) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  setScreen(false);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(data))));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const trigger = () => screen.getByRole("button", { name: "Test Gargant" });

describe("UnitHoverCard", () => {
  it("does not load anything until opened", () => {
    render(<UnitHoverCard name="Test Gargant" card={card()} />);
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows stats, weapons, abilities, keywords and the footer", async () => {
    render(<UnitHoverCard name="Test Gargant" card={card()} />);
    fireEvent.click(trigger());
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog.textContent).toContain("Test Club"));
    for (const text of ["20", "4+", "Test Rock", "Test Stomp", "Placeholder effect.", "MONSTER", FOOTER]) {
      expect(dialog.textContent).toContain(text);
    }
  });

  it("opens on mouse hover and closes after leaving", async () => {
    vi.useFakeTimers();
    render(<UnitHoverCard name="Test Gargant" card={card()} />);
    fireEvent.pointerEnter(trigger(), { pointerType: "mouse" });
    await act(async () => { await vi.advanceTimersByTimeAsync(150); });
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.pointerLeave(trigger(), { pointerType: "mouse" });
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens a bottom sheet on tap on a phone, and closes", async () => {
    setScreen(true);
    render(<UnitHoverCard name="Test Gargant" card={card()} />);
    fireEvent.pointerDown(trigger(), { pointerType: "touch" });
    fireEvent.pointerUp(trigger(), { pointerType: "touch" });
    fireEvent.click(trigger());
    const dialog = await screen.findByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    await waitFor(() => expect(dialog.textContent).toContain("Test Club"));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens a bottom sheet on long press", async () => {
    vi.useFakeTimers();
    render(<UnitHoverCard name="Test Gargant" card={card()} />);
    fireEvent.pointerDown(trigger(), { pointerType: "touch" });
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(screen.getByRole("dialog").getAttribute("aria-modal")).toBe("true");
  });

  it("closes on Escape", async () => {
    render(<UnitHoverCard name="Test Gargant" card={card()} />);
    fireEvent.click(trigger());
    await screen.findByRole("dialog");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the points note when list and current points differ", async () => {
    render(<UnitHoverCard name="Test Gargant" card={card({ note: { listPoints: 120, currentPoints: 140 } })} />);
    fireEvent.click(trigger());
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Points in this list: 120. Current data: 140.");
  });

  it("shows no points note when they agree", async () => {
    render(<UnitHoverCard name="Test Gargant" card={card()} />);
    fireEvent.click(trigger());
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).not.toContain("Points in this list");
  });

  it("handles a failed load without crashing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    render(<UnitHoverCard name="Test Gargant" card={card()} />);
    fireEvent.click(trigger());
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog.textContent).toContain("couldn't be loaded"));
    expect(dialog.textContent).toContain(FOOTER);
  });

  it("renders data as text, never as HTML", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ...data, abilities: [{ ...data.abilities[0], effect: "<img src=x onerror=alert(1)>" }] }))));
    render(<UnitHoverCard name="Test Gargant" card={card()} />);
    fireEvent.click(trigger());
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog.textContent).toContain("<img"));
    expect(dialog.querySelector("img")).toBeNull();
  });
});

describe("UnitLabel", () => {
  const version = { commitHash: "a".repeat(40), commitDate: "2026-11-18T00:00:00Z", sourceUrl: "https://example.test", licence: "None stated" };
  const unit = { id: 1, sourceId: "a", name: "Test Gargant", faction: "Sons of Behemat", points: 100, pointsByCatalogue: { "Sons of Behemat": 100 } };

  it("renders a card trigger for a matched unit", () => {
    render(<UnitLabel name="Test Gargant" index={buildUnitIndex([unit], [], version)} faction="Sons of Behemat" />);
    expect(trigger()).toBeTruthy();
  });

  it("renders plain text with nothing extra for an unmatched unit", () => {
    const { container } = render(<UnitLabel name="Mystery Unit" index={buildUnitIndex([unit], [], version)} faction="Sons of Behemat" />);
    expect(container.textContent).toBe("Mystery Unit");
    expect(container.querySelector("button")).toBeNull();
  });

  it("renders plain text before any data is loaded", () => {
    const { container } = render(<UnitLabel name="Test Gargant" index={buildUnitIndex([], [], null)} faction="Sons of Behemat" />);
    expect(container.querySelector("button")).toBeNull();
  });
});
