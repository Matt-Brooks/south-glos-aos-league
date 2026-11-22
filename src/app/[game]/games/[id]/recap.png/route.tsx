import { gameOfMode, gamePath, parseGame } from "@/lib/game-scope";
import { ImageResponse } from "next/og";
import { NextResponse } from "next/server";
import { withDb } from "@/db";
import { RECAP_HEIGHT, RECAP_WIDTH, buildRecap, chartPoints } from "@/lib/fun/recap";
import { fetchGameDetail } from "@/lib/games";
import { SITE_NAME } from "@/lib/site";

export const dynamic = "force-dynamic";

const INK = "#f6f0e7";
const MUTED = "#c0b7ad";
const GRID = "#3d383d";
const SURFACE = "#1d1a1e";
const COLOURS = ["#f48a3f", "#86c2f5"];
const CHART = { width: 540, height: 340 };
const BOX = { left: 44, right: 430, top: 14, bottom: 300 };

export async function GET(
  request: Request,
  { params }: { params: Promise<{ game: string; id: string }> },
) {
  const { game, id } = await params;
  if (!parseGame(game) || !/^\d{1,9}$/.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  // Only confirmed, undeleted games are returned here.
  const detail = await withDb((db) => fetchGameDetail(db, Number(id)));
  if (!detail || detail.game.seats.length !== 2) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const owner = gameOfMode(detail.game.mode);
  if (owner !== game) {
    return NextResponse.redirect(new URL(gamePath(owner, `/games/${id}/recap.png`), request.url));
  }
  const recap = buildRecap(detail.game, detail.rounds);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(recap.chartMax * f));
  const yFor = (value: number) => BOX.bottom - (value / recap.chartMax) * (BOX.bottom - BOX.top);
  const lines = recap.series?.map((series) => chartPoints(series, recap.chartMax, BOX)) ?? [];

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: SURFACE, color: INK, padding: "44px 52px", fontSize: 24 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", color: MUTED, fontSize: 22 }}>
          <div style={{ display: "flex", fontWeight: 700, color: INK, fontSize: 34 }}>{recap.title}</div>
          <div style={{ display: "flex" }}>{recap.date}</div>
        </div>
        <div style={{ display: "flex", marginTop: 6, fontSize: 26, color: MUTED }}>
          {detail.game.mode === "spearhead" ? "Spearhead game" : recap.plan}
        </div>

        <div style={{ display: "flex", flex: 1, marginTop: 26, justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", width: 510, justifyContent: "center" }}>
            {recap.seats.map((seat, index) => (
              <div key={seat.player} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 0", borderBottom: index === 0 ? `2px solid ${GRID}` : "none" }}>
                <div style={{ display: "flex", alignItems: "center", width: 390 }}>
                  <div style={{ display: "flex", width: 16, height: 56, borderRadius: 4, background: COLOURS[index], marginRight: 16 }} />
                  <div style={{ display: "flex", flexDirection: "column", width: 358 }}>
                    <div style={{ display: "flex", alignItems: "center", fontSize: 34, fontWeight: 700 }}>
                      {seat.player}
                      {seat.isWinner && (
                        <div style={{ display: "flex", marginLeft: 14, padding: "2px 10px", borderRadius: 6, background: INK, color: SURFACE, fontSize: 18 }}>Winner</div>
                      )}
                    </div>
                    <div style={{ display: "flex", fontSize: 23, color: MUTED }}>{seat.faction}</div>
                  </div>
                </div>
                <div style={{ display: "flex", fontSize: 68, fontWeight: 700 }}>{seat.score}</div>
              </div>
            ))}
            <div style={{ display: "flex", marginTop: 18, fontSize: 28, fontWeight: 700 }}>{recap.outcome}</div>
          </div>

          <div style={{ display: "flex", position: "relative", width: CHART.width, height: CHART.height, alignSelf: "center" }}>
            {recap.series ? (
              <div style={{ display: "flex", position: "absolute", left: 0, top: 0, width: CHART.width, height: CHART.height }}>
                <svg width={CHART.width} height={CHART.height} viewBox={`0 0 ${CHART.width} ${CHART.height}`}>
                  {ticks.map((tick) => (
                    <line key={tick} x1={BOX.left} x2={BOX.right} y1={yFor(tick)} y2={yFor(tick)} stroke={GRID} strokeWidth="1" />
                  ))}
                  {lines.map((points, index) => (
                    <polyline key={index} points={points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={COLOURS[index]} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
                  ))}
                  {lines.flatMap((points, index) =>
                    points.map((p, i) => (
                      <circle key={`${index}-${i}`} cx={p.x} cy={p.y} r="6" fill={COLOURS[index]} stroke={SURFACE} strokeWidth="2" />
                    )),
                  )}
                </svg>
                {ticks.map((tick) => (
                  <div key={tick} style={{ display: "flex", position: "absolute", left: 0, top: yFor(tick) - 11, width: BOX.left - 8, justifyContent: "flex-end", fontSize: 18, color: MUTED }}>{tick}</div>
                ))}
                {[1, 2, 3, 4, 5].map((round, i) => (
                  <div key={round} style={{ display: "flex", position: "absolute", top: BOX.bottom + 8, left: BOX.left + (i * (BOX.right - BOX.left)) / 4 - 20, width: 40, justifyContent: "center", fontSize: 18, color: MUTED }}>{`R${round}`}</div>
                ))}
                {(() => {
                  // Keeps the two end labels apart when the final scores are close.
                  const ends = lines.map((points) => points[4].y);
                  const gap = Math.abs(ends[0] - ends[1]);
                  const push = gap < 28 ? (28 - gap) / 2 : 0;
                  const upper = ends[0] <= ends[1] ? 0 : 1;
                  return recap.series!.map((series, index) => (
                    <div key={series.player} style={{ display: "flex", position: "absolute", left: BOX.right + 14, top: ends[index] - 13 + (index === upper ? -push : push), width: CHART.width - BOX.right - 14, fontSize: 21, fontWeight: 700, color: INK }}>
                      {series.player}
                    </div>
                  ));
                })()}
              </div>
            ) : (
              <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", border: `2px solid ${GRID}`, borderRadius: 12, color: MUTED, fontSize: 26 }}>
                {detail.game.mode === "spearhead" ? "Spearhead games don't record rounds" : "No round scores recorded"}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: "flex", color: MUTED, fontSize: 19, marginTop: 8 }}>{SITE_NAME}</div>
      </div>
    ),
    {
      width: RECAP_WIDTH,
      height: RECAP_HEIGHT,
      // The default is a year-long cache, which would hide admin corrections.
      headers: { "Cache-Control": "public, max-age=0, must-revalidate" },
    },
  );
}
