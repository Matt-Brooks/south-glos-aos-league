import referenceFile from "../../../data/gh_battleplans_and_tactics.json";
import type { RawReference } from "../../import/types";
import { COMMAND_POINTS, type TrackerDef } from "./progress";

const handbooks = (referenceFile as unknown as RawReference).handbooks;

/** The season's own counters, such as Fury Level, from the handbook file. */
export function seasonTrackers(handbookYear: string): TrackerDef[] {
  const handbook = handbooks.find((h) => h.season === handbookYear);
  return (handbook?.season_trackers ?? []).map(({ key, name, min, max, round_start_from }) => ({
    key,
    name,
    min,
    max,
    ...(round_start_from ? { roundStartFrom: round_start_from } : {}),
  }));
}

/** Every counter a game shows: Command Points, then the season's. */
export const gameTrackers = (handbookYear: string): TrackerDef[] => [COMMAND_POINTS, ...seasonTrackers(handbookYear)];
