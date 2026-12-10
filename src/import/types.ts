import type { RulesSource, RulesSourceBasis } from "../lib/rules-source";

export type Confidence = "High" | "Medium" | "Low" | "None";

/* Source shape: data/battletome_releases.json */

export interface RawFactionRelease {
  faction: string;
  battletome_release: string;
  notes: string;
  edition: number;
}

/* Source shapes: data/AoS_lists_matched.json */

export interface RawEnhancement {
  name: string;
  points: number | null;
}

export interface RawUnit {
  name: string;
  points: number;
  general: boolean;
  reinforced: boolean;
  enhancements: RawEnhancement[];
}

export interface RawList {
  name: string;
  points: number;
  posted: string;
  posted_by: string;
  source: string;
  faction: string;
  battle_formation: string | null;
  battle_formation_points: number | null;
  army_of_renown: string | null;
  generals_handbook: string;
  drops: number;
  wounds: number | null;
  spell_lore: string | null;
  prayer_lore: string | null;
  manifestation_lore: string | null;
  manifestation_lore_points: number | null;
  battle_tactics: string[];
  battle_tactics_source?: string | null;
  faction_terrain: { name: string; points: number | null } | null;
  regiments: { name: string; units: RawUnit[] }[];
  regiments_of_renown?: { name: string; points: number; units: string[] }[];
}

export interface RawRound {
  round: number;
  total: number;
  objectives?: number;
  battle_tactics?: number;
}

export interface RawRoundPlayer {
  player: string;
  rounds: RawRound[];
  total: number;
  objective_total?: number;
  battle_tactic_total?: number;
  tactics_scored_by_round?: Record<string, number[]>;
}

export interface RawMatchedGame {
  game_no: number;
  date: string;
  board_points: string;
  winner: string;
  first_player: string;
  first_player_source: string;
  battle_plan: {
    name: string | null;
    match_confidence: Confidence;
    notes: string;
  };
  players: {
    player: string;
    recorded_faction: string;
    match_confidence: Confidence;
    notes: string;
    list?: RawList;
    faction_canonical?: string;
    rules_source?: RulesSource;
    rules_source_basis?: RulesSourceBasis;
    days_from_battletome_release?: number;
  }[];
  round_scores?: {
    source_app: string;
    notes?: string;
    players: RawRoundPlayer[];
  };
}

/* Source shapes: data/BGStatsExport.json */

export interface RawBgPlayerScore {
  playerRefId: number;
  role?: string;
  score?: string | null;
  startPlayer?: boolean;
  winner?: boolean;
}

export interface RawBgPlay {
  uuid: string;
  gameRefId: number;
  playDate: string;
  playDateYmd: number;
  playerScores: RawBgPlayerScore[];
}

export interface RawBgStats {
  players: { id: number; name: string }[];
  plays: RawBgPlay[];
}

/* Source shape: data/gh_battleplans_and_tactics.json */

export interface RawReferenceTactic {
  tier: "Affray" | "Strike" | "Domination";
  name: string;
  condition_paraphrased: string;
}

/** A per-player counter for the season's mechanic, such as Fury Level. Shown in in-game mode. */
export interface RawSeasonTracker {
  key: string;
  name: string;
  min: number;
  /** Null when there's no maximum. */
  max: number | null;
  /** Set to this other tracker's value at the start of each battle round, such as Rage Dice from Fury Level. */
  round_start_from?: string;
}

export interface RawHandbook {
  id: string;
  name: string;
  season: string;
  realm_theme: string | null;
  season_trackers?: RawSeasonTracker[];
  legal_from: string;
  legal_from_note: string | null;
  battleplan_selection: string | null;
  battleplans: { table: number; d6: number; name: string; underdog_rule: string | null }[];
  battle_tactic_cards: { name: string; tactics: RawReferenceTactic[] }[];
}

export interface RawReference {
  edition: number;
  handbooks: RawHandbook[];
  aliases: {
    battleplans: Record<string, string>;
    battle_tactic_cards: Record<string, string>;
  };
}

export interface ImportSources {
  reference: RawReference;
  csvText: string;
  matched: RawMatchedGame[];
  bgStats: RawBgStats;
  releases: RawFactionRelease[];
}

/* Normalised import model */

export interface ImportEnhancement {
  name: string;
  points: number | null;
  includedInUnitPoints: boolean;
}

export interface ImportUnit {
  position: number;
  regimentIndex: number;
  regimentName: string;
  name: string;
  points: number | null;
  isGeneral: boolean;
  isReinforced: boolean;
  kind: "unit" | "renown_regiment" | "renown_unit";
  enhancements: ImportEnhancement[];
}

export interface ImportList {
  sourceKey: string;
  name: string;
  points: number;
  postedAt: string;
  postedBy: string;
  sourceApp: string;
  faction: string;
  battleFormation: string | null;
  battleFormationPoints: number | null;
  armyOfRenown: string | null;
  spellLore: string | null;
  prayerLore: string | null;
  manifestationLore: string | null;
  manifestationLorePoints: number | null;
  factionTerrain: string | null;
  factionTerrainPoints: number | null;
  drops: number;
  wounds: number | null;
  handbookYear: string;
  units: ImportUnit[];
  tactics: { tactic: string; source: string | null }[];
  /** The two chosen cards. Null when the source records no tactics. */
  tacticCards: [string, string] | null;
}

export interface ImportGamePlayer {
  player: string;
  faction: string | null;
  recordedFaction: string | null;
  score: number | null;
  isWinner: boolean;
  isFirst: boolean;
  listKey: string | null;
  listMatchConfidence: Confidence | null;
  listMatchNotes: string | null;
  rulesSource: RulesSource | null;
  rulesSourceBasis: RulesSourceBasis | null;
}

export interface ImportRound {
  player: string;
  round: number;
  objectives: number | null;
  tactics: number | null;
  total: number;
}

export interface ImportGame {
  sourceKey: string;
  gameNumber: number | null;
  playedOn: string;
  recordedOn: string | null;
  mode: "standard" | "spearhead";
  pointsLevel: number | null;
  handbookYear: string | null;
  battleplan: string | null;
  battleplanMatchConfidence: Confidence | null;
  battleplanMatchNotes: string | null;
  firstPlayer: string | null;
  firstPlayerSource: string | null;
  notes: string | null;
  source: string;
  roundScoresSource: string | null;
  roundScoresNotes: string | null;
  players: ImportGamePlayer[];
  rounds: ImportRound[];
  tacticsScored: { player: string; tactic: string; round: number }[];
}

export interface ValidationIssue {
  severity: "error" | "warning";
  code: string;
  where: string;
  message: string;
}

export interface ImportData {
  players: { name: string; isLeagueMember: boolean; isStandIn: boolean }[];
  factions: { name: string; aliases: string[] }[];
  factionReleases: {
    faction: string;
    battletomeRelease: string;
    notes: string;
    edition: number;
  }[];
  reference: RawReference;
  lists: ImportList[];
  games: ImportGame[];
  issues: ValidationIssue[];
}
