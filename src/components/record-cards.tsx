import Link from "next/link";
import { SampleSize } from "@/components/sample-size";
import { formatDate } from "@/lib/format";
import { gamePath, type LeagueGame } from "@/lib/game-scope";
import type { GameRecord, Records } from "@/lib/stats/league";

function RecordCard({ game, title, records, unit }: { game: LeagueGame; title: string; records: GameRecord[]; unit: string }) {
  const shown = records.slice(0, 3);
  return (
    <div className="plate p-3">
      <h3 className="text-xs text-muted">{title}</h3>
      {records.length === 0 ? (
        <p className="text-sm text-muted">No scored games</p>
      ) : (
        <>
          <p className="text-xl font-bold">
            {records[0].value} {unit}
          </p>
          <ul className="mt-1 space-y-1 text-sm">
            {shown.map((record) => (
              <li key={`${record.gameId}-${record.summary}`}>
                <Link href={gamePath(game, `/games/${record.gameId}`)} className="underline underline-offset-2">
                  {record.summary}
                </Link>
                <span className="block text-xs text-muted">
                  {record.label} · {formatDate(record.playedOn)}
                </span>
              </li>
            ))}
          </ul>
          {records.length > shown.length && (
            <p className="mt-1 text-xs text-muted">and {records.length - shown.length} more</p>
          )}
        </>
      )}
    </div>
  );
}

/** The league's record games: margins and scores, with ties shown together. */
export function RecordCards({ game, records }: { game: LeagueGame; records: Records }) {
  if (records.scoredGames === 0) return null;
  return (
    <section className="space-y-2">
      <h2 className="section-title">Records</h2>
      <p className="text-xs text-muted">
        From games with both scores recorded <SampleSize n={records.scoredGames} />
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="records">
        <RecordCard game={game} title="Biggest win" records={records.biggestWins} unit="VP margin" />
        <RecordCard game={game} title="Closest game" records={records.closestGames} unit="VP margin" />
        <RecordCard game={game} title="Highest score" records={records.highestScores} unit="VP" />
        <RecordCard game={game} title="Lowest score" records={records.lowestScores} unit="VP" />
      </div>
    </section>
  );
}
