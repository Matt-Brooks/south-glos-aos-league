import { withDb } from "@/db";
import type { Army } from "../games";
import { parseList } from "../list-parser";
import { parsedListToArmy } from "../planned/seat-check";
import { fetchPlannedGame } from "../planned/store";
import { plannedGameView, type PlannedGameView } from "../planned/view";
import { publicData } from "../public-data";
import { resolveUnit, type UnitIndex } from "../unit-data/matching";
import type { TableContext, TableUnit } from "./types";

export interface LiveSeat {
  seat: 1 | 2;
  player: string | null;
  faction: string | null;
  listName: string | null;
  cardIds: number[];
  army: Army | null;
}

export interface LiveTable {
  view: PlannedGameView;
  seats: LiveSeat[];
  table: TableContext;
  unitIndex: UnitIndex;
}

/** The units on a revealed planned game's table. Null until both lists are revealed. */
export async function loadLiveTable(plannedId: number): Promise<LiveTable | null> {
  const row = await withDb((db) => fetchPlannedGame(db, plannedId));
  if (!row) return null;
  // The same gate as the planned game page: no lists until both seats are locked.
  const view = plannedGameView(row, new Map());
  if (!view.revealed) return null;
  const unitIndex = await publicData.unitIndex();

  const seats: LiveSeat[] = view.seats.map((seat) => {
    const parsed = seat.revealed ? parseList(seat.revealed.listText) : null;
    return {
      seat: seat.seat as 1 | 2,
      player: seat.player,
      faction: seat.revealed?.faction ?? null,
      listName: parsed?.ok ? parsed.list.name : null,
      cardIds: seat.revealed?.cardIds ?? [],
      army: parsed?.ok ? parsedListToArmy(parsed.list, new Set()) : null,
    };
  });

  const units = await Promise.all(
    seats.flatMap((seat) =>
      (seat.army?.regiments ?? []).flatMap((regiment) =>
        regiment.units
          .filter((unit) => unit.kind !== "renown_regiment")
          .map(async (unit, index): Promise<TableUnit> => {
            const match = unitIndex.version ? resolveUnit(unitIndex, unit.name, seat.faction) : null;
            return {
              key: `${seat.seat}-${regiment.index}-${index}`,
              seat: seat.seat,
              player: seat.player,
              faction: seat.faction,
              listName: unit.name,
              reinforced: unit.isReinforced,
              card: match ? await publicData.unitCard(match.id) : null,
            };
          }),
      ),
    ),
  );
  return { view, seats, table: { units }, unitIndex };
}
