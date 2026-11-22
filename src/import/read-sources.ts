import { readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  ImportSources,
  RawBgStats,
  RawFactionRelease,
  RawMatchedGame,
  RawReference,
} from "./types";

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8").replace(/^﻿/, "")) as T;
}

export function readImportSources(
  dataDir = join(process.cwd(), "data"),
): ImportSources {
  return {
    reference: readJson<RawReference>(join(dataDir, "gh_battleplans_and_tactics.json")),
    csvText: readFileSync(join(dataDir, "AoS_plays_with_lists.csv"), "utf8"),
    matched: readJson<RawMatchedGame[]>(join(dataDir, "AoS_lists_matched.json")),
    bgStats: readJson<RawBgStats>(join(dataDir, "BGStatsExport.json")),
    releases: readJson<RawFactionRelease[]>(
      join(dataDir, "battletome_releases.json"),
    ),
  };
}
