import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ShareLinks } from "@/components/fun/share-links";
import { WrappedStory, type StorySlide } from "@/components/fun/wrapped-story";
import { PointsScopeControl } from "@/components/points-scope-control";
import { CountUp } from "@/components/ui/count-up";
import { StatTile } from "@/components/ui/stat-tile";
import { factionColour } from "@/lib/design/factions";
import { formatDate } from "@/lib/format";
import { WRAPPED_IMAGE, loadWrapped, wrappedHref } from "@/lib/fun/wrapped-data";
import type { PlayerWrapped } from "@/lib/fun/wrapped";
import { requireAos } from "@/lib/game-route";
import { gamePath } from "@/lib/game-scope";
import { statsHref } from "@/lib/stats/scope";

export const dynamic = "force-dynamic";

type Params = Promise<{ game: string; player: string }>;
type Query = Promise<Record<string, string | string[] | undefined>>;

function decodeName(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function seasonName(wrapped: PlayerWrapped, soFar: boolean) {
  return `${wrapped.year}${soFar ? " so far" : ""}`;
}

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Query }): Promise<Metadata> {
  const { game, player: raw } = await params;
  if (game !== "aos") return {};
  const player = decodeName(raw);
  const page = await loadWrapped(player, await searchParams);
  if (!page) return { title: "Season Wrapped" };
  const title = `${player}'s Wrapped ${page.wrapped.year}`;
  const image = wrappedHref(player, page.wrapped.year, page.filters, "/image.png");
  return {
    title,
    openGraph: { title, images: [{ url: image, ...WRAPPED_IMAGE }] },
  };
}

/** The heading every slide starts with. It takes focus when the slide changes. */
function SlideHeading({ kicker, children }: { kicker: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">{kicker}</p>
      <h2 tabIndex={-1} className="font-display text-title font-bold outline-none break-words">
        {children}
      </h2>
    </div>
  );
}

function Big({ value, unit, decimals }: { value: number; unit: string; decimals?: number }) {
  return (
    <p className="font-display text-hero leading-none font-bold">
      <CountUp value={value} decimals={decimals} />
      <span className="ml-2 align-baseline text-heading font-semibold text-muted">{unit}</span>
    </p>
  );
}

function slidesFor(wrapped: PlayerWrapped, soFar: boolean, links: { player: string; season: string; image: string; page: string }, intro: ReactNode): StorySlide[] {
  const { record } = wrapped;
  const main = wrapped.factions[0]?.name ?? null;
  const slides: (StorySlide | null)[] = [
    {
      id: "intro",
      label: "Intro",
      content: (
        <>
          <SlideHeading kicker="Season Wrapped">
            {wrapped.player}&apos;s {seasonName(wrapped, soFar)}
          </SlideHeading>
          <Big value={record.games} unit={record.games === 1 ? "game" : "games"} />
          <p className="text-sm">
            {wrapped.factions.length > 0
              ? `With ${plural(wrapped.factions.length, "faction")}${main ? `, mostly ${main}` : ""}.`
              : "No factions recorded."}
          </p>
          {intro}
        </>
      ),
    },
    {
      id: "record",
      label: "Record",
      content: (
        <>
          <SlideHeading kicker="The record">
            {record.wins}–{record.draws}–{record.losses}
          </SlideHeading>
          <p className="text-sm text-muted">Wins, draws and losses.</p>
          <div className="grid grid-cols-2 gap-3">
            {record.vpTotal !== null && (
              <StatTile label="Victory points scored" count={record.vpTotal} detail={`From ${plural(record.scoredGames, "scored game")}`} />
            )}
            {record.vpAverage !== null && <StatTile label="VP per game" count={record.vpAverage} decimals={1} />}
            <StatTile label="First turns taken" count={record.firstTurns} detail={`Of ${plural(record.games, "game")}`} />
          </div>
        </>
      ),
    },
    wrapped.factions.length === 0
      ? null
      : {
          id: "armies",
          label: "Armies",
          content: (
            <>
              <SlideHeading kicker="Armies">{main}</SlideHeading>
              <ul className="space-y-2" aria-label="Games with each faction">
                {wrapped.factions.map((faction) => (
                  <li key={faction.name} className="space-y-1 text-sm">
                    <div className="flex justify-between gap-2">
                      <span className="min-w-0 break-words">{faction.name}</span>
                      <span className="tabular-nums">{plural(faction.n, "game")}</span>
                    </div>
                    <div className="h-2 rounded-full bg-line" aria-hidden="true">
                      <div
                        className="h-2 rounded-full"
                        style={{ width: `${(faction.n / wrapped.factions[0].n) * 100}%`, background: factionColour(faction.name) }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ),
        },
    !wrapped.units
      ? null
      : {
          id: "units",
          label: "Most fielded unit",
          content: (
            <>
              <SlideHeading kicker="Most fielded unit">{wrapped.units.fielded[0].name}</SlideHeading>
              <p className="text-sm">
                In {plural(wrapped.units.fielded[0].n, "army", "armies")} of {wrapped.units.armies} recorded, out of{" "}
                {plural(wrapped.units.distinct, "different unit")} fielded this season.
              </p>
              {wrapped.units.fielded.length > 1 && (
                <ol className="divide-y divide-line text-sm" aria-label="Also fielded">
                  {wrapped.units.fielded.slice(1, 5).map((unit) => (
                    <li key={unit.name} className="flex justify-between gap-2 py-1.5">
                      <span className="min-w-0 break-words">{unit.name}</span>
                      <span className="tabular-nums">{unit.n}</span>
                    </li>
                  ))}
                </ol>
              )}
            </>
          ),
        },
    !wrapped.debuts
      ? null
      : {
          id: "debuts",
          label: "First appearances",
          content: (
            <>
              <SlideHeading kicker="First appearances">
                {plural(wrapped.debuts.length, "new unit")} on the table
              </SlideHeading>
              <p className="text-sm text-muted">Units nobody in the league had fielded before {wrapped.player} did.</p>
              <ul className="space-y-1.5 text-sm">
                {wrapped.debuts.slice(0, 8).map((debut) => (
                  <li key={debut.name} className="break-words">
                    <span className="font-medium">{debut.name}</span>{" "}
                    <span className="text-muted">
                      {debut.gameLabel}, {formatDate(debut.playedOn)}
                      {debut.newVariantOf && `. New variant of ${debut.newVariantOf}`}
                    </span>
                  </li>
                ))}
              </ul>
              {wrapped.debuts.length > 8 && <p className="text-xs text-muted">And {wrapped.debuts.length - 8} more.</p>}
            </>
          ),
        },
    wrapped.winRun === null
      ? null
      : {
          id: "win-run",
          label: "Win run",
          content: (
            <>
              <SlideHeading kicker="On a roll">Longest win run</SlideHeading>
              <Big value={wrapped.winRun} unit="wins in a row" />
            </>
          ),
        },
    !wrapped.gameOfSeason
      ? null
      : {
          id: "game",
          label: "Game of your season",
          content: (
            <>
              <SlideHeading kicker="Game of your season">{wrapped.gameOfSeason.summary}</SlideHeading>
              <p className="text-sm">
                {wrapped.gameOfSeason.label} against {wrapped.gameOfSeason.opponent}, {formatDate(wrapped.gameOfSeason.playedOn)}.{" "}
                {plural(wrapped.gameOfSeason.leadChanges, "lead change")} and a {wrapped.gameOfSeason.margin} VP margin.
              </p>
              {wrapped.comeback && (
                <p className="text-sm">
                  Biggest comeback: {wrapped.comeback.deficit} VP down before round {wrapped.comeback.beforeRound} against{" "}
                  {wrapped.comeback.loser}, and still won ({wrapped.comeback.label}).
                </p>
              )}
              <Link href={gamePath("aos", `/games/${wrapped.gameOfSeason.gameId}`)} className="text-sm underline underline-offset-2">
                See the game
              </Link>
            </>
          ),
        },
    !wrapped.opponent
      ? null
      : {
          id: "opponent",
          label: "Most played opponent",
          content: (
            <>
              <SlideHeading kicker="Most played opponent">{wrapped.opponent.name}</SlideHeading>
              <Big value={wrapped.opponent.games} unit={wrapped.opponent.games === 1 ? "game" : "games"} />
              <p className="text-sm">
                {wrapped.opponent.wins}–{wrapped.opponent.draws}–{wrapped.opponent.losses} in wins, draws and losses against{" "}
                {wrapped.opponent.name}.
              </p>
            </>
          ),
        },
    !wrapped.plan
      ? null
      : {
          id: "plan",
          label: "Favourite battleplan",
          content: (
            <>
              <SlideHeading kicker="Favourite battleplan">{wrapped.plan.plan.name}</SlideHeading>
              <p className="text-sm">
                Played {plural(wrapped.plan.plan.n, "time")}, from {plural(wrapped.plan.counted, "game")} with a known plan.
              </p>
            </>
          ),
        },
    {
      id: "summary",
      label: "Summary",
      content: (
        <>
          <SlideHeading kicker="Share it">{wrapped.player}&apos;s season card</SlideHeading>
          <Image
            src={links.image}
            alt={`${wrapped.player}'s ${wrapped.year} summary: ${plural(record.games, "game")}, ${record.wins} wins, ${record.draws} draws and ${record.losses} losses.`}
            width={WRAPPED_IMAGE.width}
            height={WRAPPED_IMAGE.height}
            unoptimized
            className="mx-auto h-auto w-full max-w-xs rounded-card"
          />
          <ShareLinks pagePath={links.page} imagePath={links.image} title={`${wrapped.player}'s Wrapped ${wrapped.year}`} />
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Link href={links.player} className="underline underline-offset-2">{wrapped.player}&apos;s page</Link>
            <Link href={links.season} className="underline underline-offset-2">Season {wrapped.year}</Link>
            <Link href={gamePath("aos", `/wrapped?year=${wrapped.year}`)} className="underline underline-offset-2">Everyone&apos;s Wrapped</Link>
          </p>
        </>
      ),
    },
  ];
  return slides.filter((slide): slide is StorySlide => slide !== null);
}

export default async function WrappedPage({ params, searchParams }: { params: Params; searchParams: Query }) {
  const game = await requireAos(params);
  const player = decodeName((await params).player);
  const query = await searchParams;
  const page = await loadWrapped(player, query);
  if (!page) notFound();
  const { wrapped, filters, soFar } = page;
  const scoped = { ...filters, handbook: wrapped.year };
  const links = {
    player: statsHref(`/players/${encodeURIComponent(player)}`, scoped),
    season: `${gamePath(game, "/season")}?year=${wrapped.year}${filters.pointsInUrl ? `&points=${filters.points}` : ""}`,
    image: wrappedHref(player, wrapped.year, filters, "/image.png"),
    page: wrappedHref(player, wrapped.year, filters),
  };
  const intro = (
    <PointsScopeControl
      game={game}
      path={`/wrapped/${encodeURIComponent(player)}`}
      params={{ ...query, year: wrapped.year }}
      points={filters.points}
      fullPointsGames={page.fullPointsGames}
    />
  );
  const accent = factionColour(wrapped.factions[0]?.name ?? null);

  return (
    <main className="mx-auto max-w-lg space-y-3 px-4 py-6">
      <h1 className="sr-only">
        {player}&apos;s Season Wrapped {seasonName(wrapped, soFar)}
      </h1>
      <WrappedStory title={`${player}'s Season Wrapped`} slides={slidesFor(wrapped, soFar, links, intro)} accent={accent} />
    </main>
  );
}
