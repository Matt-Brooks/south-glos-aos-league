import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { clearPlannedListsAction } from "@/app/admin/actions";
import { CsrfField } from "@/components/admin/admin-nav";
import { AdminView } from "@/components/admin-view";
import { ArmyDetails } from "@/components/army-card";
import { ShareLinks } from "@/components/fun/share-links";
import {
  CancelButton,
  ConfirmSubmit,
  DetailsEditor,
  LeagueCodeForm,
  PlanPicker,
  UnlockButton,
} from "@/components/planned/controls";
import { SeatForm } from "@/components/planned/seat-form";
import { WhatsAppShare } from "@/components/planned/whatsapp-share";
import { TacticCards } from "@/components/tactic-cards";
import { FactionName } from "@/components/ui/badge";
import { withDb } from "@/db";
import { getCsrfToken } from "@/lib/admin/guard";
import { factionColour } from "@/lib/design/factions";
import { formatDate } from "@/lib/format";
import { requireAos } from "@/lib/game-route";
import { canChange, leagueAccess } from "@/lib/league-access";
import { parseList } from "@/lib/list-parser";
import { parsedListToArmy } from "@/lib/planned/seat-check";
import { fetchPlannedGame, fetchPlannerPlayers } from "@/lib/planned/store";
import { plannedGameView, seatCookie, type PlannedSeatView } from "@/lib/planned/view";
import { publicData } from "@/lib/public-data";
import { fetchCardViews, fetchReferenceOptions } from "@/lib/reference/queries";
import { unitKey } from "@/lib/units/normalise";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Upcoming game", robots: { index: false } };

const STATUS_LABEL = {
  open: "Lists open",
  confirmed: "Confirmed, ready to score",
  completed: "Played and scored",
  cancelled: "Cancelled",
} as const;

/** An original padlock mark for a submitted list. */
function LockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 28" className="h-8 w-7 shrink-0">
      <path d="M6 12V8a6 6 0 0 1 12 0v4" fill="none" stroke="var(--color-brass)" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="2" y="12" width="20" height="15" rx="3" fill="var(--color-ember)" />
      <circle cx="12" cy="18.5" r="2" fill="var(--color-on-ember)" />
      <path d="M12 20v3" stroke="var(--color-on-ember)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function LockedSeat({ seat, plannedId, canUnlock }: { seat: PlannedSeatView; plannedId: number; canUnlock: boolean }) {
  return (
    <div className="space-y-3" data-testid={`seat-locked-${seat.seat}`}>
      <p className="flex items-center gap-3 font-display text-heading font-semibold">
        <LockIcon />
        <span>
          {seat.player}
          <span className="block text-sm font-normal text-muted font-sans">List submitted</span>
        </span>
      </p>
      {seat.mine && canUnlock && <UnlockButton id={plannedId} seat={seat.seat} seatId={seat.id} />}
    </div>
  );
}

export default async function PlannedGamePage({ params }: { params: Promise<{ game: string; id: string }> }) {
  await requireAos(params);
  const { id: rawId } = await params;
  if (!/^\d{1,9}$/.test(rawId)) notFound();
  const id = Number(rawId);

  const [row, access, csrf, store] = await Promise.all([
    withDb((db) => fetchPlannedGame(db, id)),
    leagueAccess(),
    getCsrfToken(),
    cookies(),
  ]);
  if (!row) notFound();
  // The gate: lists only leave the server once both seats are locked.
  const view = plannedGameView(row, new Map(row.seats.map((seat) => [seat.id, store.get(seatCookie(seat.id))?.value])));
  const editable = canChange(access);
  const admin = csrf !== null;
  const live = view.status === "open" || view.status === "confirmed";

  const [reference, players] = await Promise.all([
    withDb((db) => fetchReferenceOptions(db)),
    view.status === "open" && !view.revealed ? withDb((db) => fetchPlannerPlayers(db)) : Promise.resolve([]),
  ]);
  const cards = reference.cards.filter((card) => card.handbookYear === view.handbookYear);
  const plans = reference.battleplans.filter((plan) => plan.handbookYear === view.handbookYear);

  // Only once revealed: the parsed lists, their cards and which units are new to the league.
  const revealed = view.revealed
    ? await (async () => {
        const [cardViews, lists, unitIndex] = await Promise.all([
          withDb((db) => fetchCardViews(db, view.seats.flatMap((seat) => seat.revealed?.cardIds ?? []))),
          publicData.armyLists("aos"),
          publicData.unitIndex(),
        ]);
        const fielded = new Set(lists.flatMap((list) => list.units.flatMap((unit) => [unitKey(unit.name), ...(unit.unitName ? [unitKey(unit.unitName)] : [])])));
        return {
          unitIndex,
          seats: view.seats.map((seat) => {
            const parsed = parseList(seat.revealed!.listText);
            return {
              seat,
              parsed: parsed.ok ? parsed : null,
              army: parsed.ok ? parsedListToArmy(parsed.list, fielded) : null,
              cards: seat.revealed!.cardIds.flatMap((cardId) => cardViews.get(cardId) ?? []),
            };
          }),
        };
      })()
    : null;

  const otherPlayer = (seat: number) => view.seats.find((s) => s.seat !== seat)?.playerId ?? null;
  const title = view.seats.every((seat) => seat.player)
    ? `${view.seats[0].player} v ${view.seats[1].player}`
    : "Upcoming game";
  const pagePath = `/aos/upcoming/${id}`;

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <div className="space-y-2">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">Upcoming game</p>
        <h1 className="page-title">{title}</h1>
        <p className="text-sm" data-testid="planned-summary">
          {formatDate(view.scheduledOn)} · {view.pointsLevel} points · Handbook {view.handbookYear}
          {view.battleplan && ` · ${view.battleplan}`}
        </p>
        <p className="text-sm text-muted" data-testid="planned-status">
          {view.status === "open" && view.revealed ? "Both lists revealed · choose the battleplan" : STATUS_LABEL[view.status]}
          {view.status === "open" && !view.revealed && ` · ${view.lockedCount} of 2 lists locked`}
        </p>
        <AdminView show={admin} />
      </div>

      {view.status === "completed" && view.gameId !== null && (
        <Link href={`/aos/games/${view.gameId}`} className="plate block p-card font-semibold underline underline-offset-2">
          See the game and its scores
        </Link>
      )}
      {view.status === "cancelled" && <p className="plate p-card text-sm">This game was cancelled.</p>}

      {live && !editable && access !== "unset" && <LeagueCodeForm />}
      {live && access === "unset" && (
        <p className="plate p-card text-sm">Ask an admin to set the league code before lists can be locked.</p>
      )}

      {view.status === "open" && view.lockedCount === 0 && editable && (
        <section className="plate space-y-2 p-card">
          <h2 className="section-title">Date and points</h2>
          <DetailsEditor id={id} scheduledOn={view.scheduledOn} pointsLevel={view.pointsLevel} />
        </section>
      )}

      {!view.revealed && view.status === "open" && (
        <section className="grid gap-4 md:grid-cols-2" aria-label="Lists">
          {view.seats.map((seat) => (
            <div key={seat.id} className="plate p-card">
              {seat.locked ? (
                <LockedSeat seat={seat} plannedId={id} canUnlock={editable} />
              ) : editable ? (
                <SeatForm
                  plannedId={id}
                  seat={seat.seat as 1 | 2}
                  playerId={seat.playerId}
                  players={players}
                  cards={cards}
                  takenPlayerId={otherPlayer(seat.seat)}
                />
              ) : (
                <p className="text-sm text-muted" data-testid={`seat-waiting-${seat.seat}`}>
                  {seat.player ? `${seat.player}: waiting for their list.` : `Player ${seat.seat} not chosen yet.`}
                </p>
              )}
            </div>
          ))}
        </section>
      )}

      {revealed && (
        <>
          {live && (
            <Link
              href={`${pagePath}/live`}
              data-testid="in-game-mode"
              className="plate plate-hover flex min-h-14 items-center justify-between gap-3 p-card"
            >
              <span>
                <span className="block font-display text-heading font-semibold">In-game mode</span>
                <span className="block text-sm text-muted">
                  Both lists on one screen for a propped-up tablet. Ask about any unit by voice or by typing.
                </span>
              </span>
              <span aria-hidden="true" className="text-heading">→</span>
            </Link>
          )}

          <section className="space-y-3" data-testid="planned-tactics">
            <h2 className="section-title">Battle tactics</h2>
            <div className="grid gap-4 md:grid-cols-2">
              {revealed.seats.map(({ seat, cards: seatCards }) => (
                <div key={seat.id} className="plate space-y-2 border-t-3 p-card" style={{ borderTopColor: factionColour(seat.revealed!.faction) }}>
                  <p className="font-display text-heading font-semibold">{seat.player}</p>
                  <TacticCards cards={seatCards} certain />
                </div>
              ))}
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-2" aria-label="Revealed lists" data-testid="planned-lists">
            {revealed.seats.map(({ seat, parsed, army }) => (
              <div key={seat.id} className="plate min-w-0 space-y-3 border-t-3 p-4" style={{ borderTopColor: factionColour(seat.revealed!.faction) }} data-testid={`planned-list-${seat.seat}`}>
                <div>
                  <h2 className="font-display text-heading font-semibold tracking-wide uppercase">{seat.player}</h2>
                  <p className="text-sm text-muted">
                    <FactionName faction={seat.revealed!.faction} />
                    {parsed && ` · ${parsed.list.name}`}
                  </p>
                </div>
                {army && parsed ? (
                  <ArmyDetails
                    army={army}
                    points={parsed.list.points}
                    battleFormation={parsed.list.battleFormation}
                    unitIndex={revealed.unitIndex}
                    faction={seat.revealed!.faction}
                  />
                ) : (
                  <p className="text-sm text-muted">This list couldn&apos;t be read.</p>
                )}
              </div>
            ))}
          </section>

          {live && (
            <section className="plate space-y-3 p-card">
              <h2 className="section-title">Share to WhatsApp</h2>
              <p className="text-sm text-muted">Sends the game, the battleplan once it&apos;s chosen, and both lists with their tactics.</p>
              <WhatsAppShare
                path={pagePath}
                details={{
                  scheduledOn: view.scheduledOn,
                  pointsLevel: view.pointsLevel,
                  handbookYear: view.handbookYear,
                  battleplan: view.battleplan,
                  seats: revealed.seats.map(({ seat, cards: seatCards }) => ({
                    player: seat.player ?? `Player ${seat.seat}`,
                    faction: seat.revealed!.faction,
                    cards: seatCards.map((card) => card.name),
                    listText: seat.revealed!.listText,
                  })),
                }}
              />
            </section>
          )}

          {live && (
            <section className="plate space-y-3 p-card">
              <h2 className="section-title">Battleplan</h2>
              {editable ? (
                <PlanPicker id={id} plans={plans} current={view.battleplanId} />
              ) : (
                <p className="text-sm">{view.battleplan ?? "Not chosen yet."}</p>
              )}
            </section>
          )}

          {view.status === "confirmed" && (
            <Link
              href={`${pagePath}/score`}
              data-testid="submit-scores"
              className="flex min-h-14 items-center justify-center rounded-control bg-ember px-4 font-display text-heading font-semibold text-on-ember"
            >
              Submit scores
            </Link>
          )}
        </>
      )}

      {live && (
        <section className="space-y-3 border-t border-line pt-4">
          <h2 className="section-title">Share</h2>
          <ShareLinks pagePath={pagePath} title={title} />
          {editable && <CancelButton id={id} />}
        </section>
      )}

      {admin && live && (
        <section className="space-y-2 border-t border-line pt-4" data-testid="planned-admin">
          <h2 className="section-title">Admin</h2>
          <p className="text-sm text-muted">
            Clear both lists, players and the battleplan, and set points back to 2000. The date stays, and the game
            stays planned.
          </p>
          <form action={clearPlannedListsAction}>
            <CsrfField token={csrf} />
            <input type="hidden" name="plannedId" value={id} />
            <ConfirmSubmit
              message="Clear both lists and the battleplan? Players will need to lock new lists."
              className="min-h-11 rounded-control border border-loss px-4 text-sm font-medium"
            >
              Clear lists
            </ConfirmSubmit>
          </form>
        </section>
      )}
    </main>
  );
}
