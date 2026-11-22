import { requireAos } from "@/lib/game-route";
import { gamePath } from "@/lib/game-scope";
import { AdminView } from "@/components/admin-view";
import { isAdmin } from "@/lib/session";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArmyDetails } from "@/components/army-card";
import { ListDiffView } from "@/components/armies/list-diff";
import { ConfidenceBadge } from "@/components/confidence-badge";
import { RulesBadge } from "@/components/rules-badge";
import { SampleSize } from "@/components/sample-size";
import { UnitDataAttribution } from "@/components/units/unit-data-attribution";
import { withDb } from "@/db";
import { diffLists, relatedLists } from "@/lib/armies/analysis";
import { fetchArmyLists } from "@/lib/armies/data";
import { formatDate } from "@/lib/format";
import { fetchArmies, fetchGames, gameTitle } from "@/lib/games";
import { fetchUnitIndex } from "@/lib/unit-data/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "List" };

export default async function ListPage({
  params,
}: {
  params: Promise<{ game: string; id: string }>;
}) {
  const scope = await requireAos(params);
  const admin = await isAdmin();
  const { id: rawId } = await params;
  if (!/^\d{1,9}$/.test(rawId)) notFound();
  const id = Number(rawId);

  const [allLists, games, armies, unitIndex] = await withDb((db) =>
    Promise.all([
      fetchArmyLists(db, scope),
      fetchGames(db, scope),
      fetchArmies(db, [id]),
      fetchUnitIndex(db),
    ]),
  );
  const list = allLists.find((item) => item.id === id);
  const army = armies.get(id);
  if (!list || !army) notFound();

  const uses = games
    .flatMap((game) =>
      game.seats
        .filter((seat) => seat.listId === id)
        .map((seat) => ({
          game,
          seat,
          opponent: game.seats.find((other) => other !== seat) ?? null,
        })),
    )
    .sort((a, b) => a.game.playedOn.localeCompare(b.game.playedOn));
  const versions = relatedLists(list, allLists);

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div className="space-y-1">
        <Link
          href={gamePath(scope, `/armies?faction=${encodeURIComponent(list.faction)}`)}
          className="text-sm underline underline-offset-2"
        >
          {list.faction} armies
        </Link>
        <h1 className="text-2xl font-bold break-words">{list.name}</h1>
        <p className="text-sm text-foreground/70">
          {list.player ?? "Unknown player"} · {list.faction}
          {list.postedAt ? ` · Posted ${formatDate(list.postedAt.slice(0, 10))}` : ""}
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="min-w-0 space-y-3 rounded-lg border border-black/10 p-4 dark:border-white/15" data-testid="full-list">
          <h2 className="text-lg font-semibold">Full list</h2>
          <ArmyDetails
            army={army}
            points={list.points}
            battleFormation={list.battleFormation}
            unitIndex={unitIndex}
            faction={list.faction}
          />
        </section>

        <div className="min-w-0 space-y-6">
          <section className="space-y-2" data-testid="list-uses">
            <AdminView show={admin} />
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
              Where it was used <SampleSize n={uses.length} />
            </h2>
            <ul className="divide-y divide-black/10 dark:divide-white/15">
              {uses.map(({ game, seat, opponent }) => {
                const confidence = seat.listMatchConfidence ?? "None";
                const result = seat.isWinner
                  ? "Won"
                  : opponent?.isWinner
                    ? "Lost"
                    : "Tied";
                return (
                  <li key={game.id} className="space-y-1 py-2 text-sm">
                    <p>
                      {admin && confidence !== "High" && <span className="italic">Possibly: </span>}
                      <Link href={gamePath(scope, `/games/${game.id}`)} className="font-medium underline underline-offset-2">
                        {gameTitle(game)}
                      </Link>{" "}
                      <span className="text-foreground/70">{formatDate(game.playedOn)}</span>
                    </p>
                    <p>
                      {result} {seat.score ?? "–"}-{opponent?.score ?? "–"} v {opponent?.player ?? "Unknown"}
                      {opponent?.faction ? ` (${opponent.faction})` : ""}
                    </p>
                    <div className="flex flex-wrap items-start gap-2">
                      {admin && <ConfidenceBadge confidence={confidence} note={seat.listMatchNotes} label="List match" />}
                      <RulesBadge
                        faction={seat.faction}
                        release={seat.release}
                        rulesSource={seat.rulesSource}
                        rulesSourceBasis={seat.rulesSourceBasis}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="space-y-2" data-testid="version-history">
            <h2 className="text-lg font-semibold">Version history</h2>
            <p className="text-xs text-foreground/70">
              {list.faction} lists with the same name or player, oldest first. Each is compared with
              the one before it.
            </p>
            {versions.length <= 1 ? (
              <p className="text-sm text-foreground/70">No other versions.</p>
            ) : (
              <ol className="space-y-2">
                {versions.map((version, index) => {
                  const isCurrent = version.id === list.id;
                  const previous = versions[index - 1];
                  return (
                    <li
                      key={version.id}
                      aria-current={isCurrent ? "true" : undefined}
                      className={`rounded-lg border p-3 ${
                        isCurrent
                          ? "border-foreground"
                          : "border-black/10 dark:border-white/15"
                      }`}
                    >
                      <p className="text-sm break-words">
                        {isCurrent ? (
                          <span className="font-semibold">{version.name} (this list)</span>
                        ) : (
                          <Link href={gamePath(scope, `/lists/${version.id}`)} className="font-medium underline underline-offset-2">
                            {version.name}
                          </Link>
                        )}
                      </p>
                      <p className="text-xs text-foreground/70">
                        {version.player}
                        {version.postedAt ? ` · ${formatDate(version.postedAt.slice(0, 10))}` : ""}
                        {` · ${version.points} pts`}
                      </p>
                      {previous ? (
                        <details open={isCurrent} className="mt-1">
                          <summary className="cursor-pointer text-xs font-medium">
                            Changes from {previous.name}
                          </summary>
                          <div className="mt-2">
                            <ListDiffView
                              diff={diffLists(previous, version)}
                              unitIndex={unitIndex}
                              faction={list.faction}
                            />
                          </div>
                        </details>
                      ) : (
                        <p className="mt-1 text-xs text-foreground/70">First version.</p>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </div>

      <UnitDataAttribution index={unitIndex} />
    </main>
  );
}
