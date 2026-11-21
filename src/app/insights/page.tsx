import type { Metadata } from "next";
import { withDb } from "@/db";
import { formatAverage, formatPercent } from "@/lib/format";
import { fetchGames } from "@/lib/games";
import { compareRulesSources, type RulesGroup } from "@/lib/insights";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Insights" };

function GroupStats({ title, group }: { title: string; group: RulesGroup }) {
  return (
    <div
      data-testid={`rules-${group.rulesSource}`}
      className="rounded-md bg-black/[.04] p-3 dark:bg-white/[.07]"
    >
      <p className="font-semibold">{title}</p>
      <p className="text-xs text-foreground/70">
        n={group.n}
        {group.isLowSample ? " · Low sample" : ""}
      </p>
      <dl className="mt-2 space-y-2">
        <div>
          <dt className="text-xs text-foreground/70">Win rate</dt>
          <dd className="text-xl font-bold">{formatPercent(group.winRate)}</dd>
          <dd className="text-xs text-foreground/70">
            {group.wins}W {group.ties}T {group.losses}L
          </dd>
        </div>
        <div>
          <dt className="text-xs text-foreground/70">Average score</dt>
          <dd className="text-xl font-bold">
            {formatAverage(group.averageScore)}
          </dd>
          <dd className="text-xs text-foreground/70">n={group.scoredN}</dd>
        </div>
      </dl>
    </div>
  );
}

export default async function InsightsPage() {
  const games = await withDb((db) => fetchGames(db));
  const { index, battletome, headToHead, caveats } = compareRulesSources(games);

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">
      <h1 className="text-2xl font-bold">Insights</h1>

      <section
        aria-labelledby="rules-card"
        className="space-y-3 rounded-lg border border-black/10 p-4 dark:border-white/15"
      >
        <div>
          <h2 id="rules-card" className="text-lg font-semibold">
            Index vs battletome lists
          </h2>
          <p className="text-sm text-foreground/70">
            Standard games with a matched or possible list. Spearhead is not
            included.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <GroupStats title="Index" group={index} />
          <GroupStats title="Battletome" group={battletome} />
        </div>

        <p className="text-sm" data-testid="head-to-head">
          <strong>Head to head (n={headToHead.n}):</strong> index lists won{" "}
          {headToHead.indexWins}, tied {headToHead.ties} and lost{" "}
          {headToHead.indexLosses} against battletome lists.
        </p>

        <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="caveats">
          {caveats.map((caveat) => (
            <li key={caveat}>{caveat}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}
