import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import { factionHex } from "@/lib/design/factions";
import { WRAPPED_IMAGE, loadWrapped } from "@/lib/fun/wrapped-data";
import { SITE_NAME } from "@/lib/site";

export const dynamic = "force-dynamic";

const INK = "#f6f0e7";
const MUTED = "#c0b7ad";
const LINE = "#3d383d";
const SURFACE = "#1d1a1e";
const RAISED = "#262227";

function decodeName(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Tile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: 470, padding: "24px 28px", background: RAISED, borderRadius: 18, marginBottom: 24 }}>
      <div style={{ display: "flex", fontSize: 26, color: MUTED }}>{label}</div>
      <div style={{ display: "flex", fontSize: 50, fontWeight: 700, marginTop: 6, lineHeight: 1.1 }}>{value}</div>
      {detail && <div style={{ display: "flex", fontSize: 24, color: MUTED, marginTop: 6 }}>{detail}</div>}
    </div>
  );
}

/** One player's season as a portrait card for the group chat. */
export async function GET(request: Request, { params }: { params: Promise<{ game: string; player: string }> }) {
  const { game, player: raw } = await params;
  if (game !== "aos") return NextResponse.json({ error: "Not found" }, { status: 404 });
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const page = await loadWrapped(decodeName(raw), query);
  if (!page) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { wrapped, soFar } = page;
  const { record } = wrapped;
  const main = wrapped.factions[0]?.name ?? null;
  const accent = factionHex(main);

  const tiles: { label: string; value: string; detail?: string }[] = [
    { label: "Wins, draws, losses", value: `${record.wins}–${record.draws}–${record.losses}` },
    ...(record.vpTotal === null ? [] : [{ label: "Victory points", value: String(record.vpTotal), detail: `${record.vpAverage} per game` }]),
    ...(main ? [{ label: "Main army", value: main, detail: plural(wrapped.factions[0].n, "game") }] : []),
    ...(wrapped.units ? [{ label: "Most fielded unit", value: wrapped.units.fielded[0].name, detail: plural(wrapped.units.fielded[0].n, "army", "armies") }] : []),
    ...(wrapped.debuts ? [{ label: "First appearances", value: plural(wrapped.debuts.length, "new unit") }] : []),
    ...(wrapped.winRun === null ? [] : [{ label: "Longest win run", value: `${wrapped.winRun} in a row` }]),
    ...(wrapped.opponent ? [{ label: "Most played opponent", value: wrapped.opponent.name, detail: plural(wrapped.opponent.games, "game") }] : []),
    ...(wrapped.plan ? [{ label: "Favourite battleplan", value: wrapped.plan.plan.name }] : []),
  ].slice(0, 8);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: SURFACE, color: INK, padding: "64px 56px 48px", borderTop: `16px solid ${accent}` }}>
        <div style={{ display: "flex", fontSize: 28, color: MUTED, letterSpacing: 2 }}>SEASON WRAPPED {wrapped.year}{soFar ? " SO FAR" : ""}</div>
        <div style={{ display: "flex", fontSize: 92, fontWeight: 700, marginTop: 8, lineHeight: 1 }}>{wrapped.player}</div>
        <div style={{ display: "flex", fontSize: 40, marginTop: 18, color: INK }}>
          {plural(record.games, "game")}
          {wrapped.factions.length > 0 ? ` · ${plural(wrapped.factions.length, "faction")}` : ""}
        </div>
        <div style={{ display: "flex", height: 3, background: LINE, marginTop: 40, marginBottom: 40 }} />
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", flex: 1, alignContent: "flex-start" }}>
          {tiles.map((tile) => (
            <Tile key={tile.label} {...tile} />
          ))}
        </div>
        <div style={{ display: "flex", fontSize: 24, color: MUTED }}>{SITE_NAME}</div>
      </div>
    ),
    {
      ...WRAPPED_IMAGE,
      // The default is a year-long cache, which would hide later games and corrections.
      headers: { "Cache-Control": "public, max-age=0, must-revalidate" },
    },
  );
}
