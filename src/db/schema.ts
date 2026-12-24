import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  UnitAbility,
  UnitChangeSummary,
  UnitCoreStats,
  UnitWeapon,
} from "../lib/unit-data/types";

export const gameMode = pgEnum("game_mode", ["standard", "spearhead"]);
export const gameStatus = pgEnum("game_status", ["draft", "confirmed"]);
export const matchConfidence = pgEnum("match_confidence", [
  "High",
  "Medium",
  "Low",
  "None",
]);
export const screenshotKind = pgEnum("screenshot_kind", ["plan", "score"]);
export const listUnitKind = pgEnum("list_unit_kind", [
  "unit",
  "renown_regiment",
  "renown_unit",
]);

export const rulesSource = pgEnum("rules_source", ["index", "battletome"]);
export const rulesSourceBasis = pgEnum("rules_source_basis", [
  "date_comparison",
  "manual",
]);

export const battleTacticTier = pgEnum("battle_tactic_tier", [
  "affray",
  "strike",
  "domination",
]);

export const players = pgTable("players", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique(),
  isLeagueMember: boolean("is_league_member").notNull().default(false),
  isStandIn: boolean("is_stand_in").notNull().default(false),
});

export const factions = pgTable("factions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique(),
  aliases: text("aliases")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
});

export const factionReleases = pgTable(
  "faction_releases",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    factionId: integer("faction_id")
      .notNull()
      .references(() => factions.id),
    battletomeRelease: date("battletome_release", { mode: "string" }).notNull(),
    notes: text("notes"),
    edition: integer("edition").notNull(),
  },
  (t) => [
    unique("faction_releases_faction_edition_unique").on(
      t.factionId,
      t.edition,
    ),
  ],
);

/** Reference data. Loaded only from data/gh_battleplans_and_tactics.json. */
export const handbooks = pgTable("handbooks", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  slug: text("slug").notNull().unique(),
  /** For example 2026-27. Games, lists, plans and cards refer to this. */
  season: text("season").notNull().unique(),
  name: text("name").notNull(),
  realmTheme: text("realm_theme"),
  legalFrom: date("legal_from", { mode: "string" }).notNull(),
  legalFromNote: text("legal_from_note"),
  battleplanSelection: text("battleplan_selection"),
});

export const battleplans = pgTable(
  "battleplans",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    name: text("name").notNull(),
    handbookYear: text("handbook_year")
      .notNull()
      .references(() => handbooks.season),
    tableNumber: integer("table_number").notNull(),
    d6: integer("d6").notNull(),
    underdogRule: text("underdog_rule"),
    notes: text("notes"),
  },
  (t) => [
    unique("battleplans_name_year_unique").on(t.name, t.handbookYear),
    // Lets a game's foreign key include the handbook.
    unique("battleplans_year_id_unique").on(t.handbookYear, t.id),
    check("battleplans_d6_check", sql`${t.d6} BETWEEN 1 AND 6`),
    check("battleplans_table_check", sql`${t.tableNumber} >= 1`),
  ],
);

export const battleTacticCards = pgTable(
  "battle_tactic_cards",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    handbookYear: text("handbook_year")
      .notNull()
      .references(() => handbooks.season),
    name: text("name").notNull(),
  },
  (t) => [
    unique("battle_tactic_cards_name_year_unique").on(t.name, t.handbookYear),
    // Lets a list's foreign keys include the handbook.
    unique("battle_tactic_cards_year_id_unique").on(t.handbookYear, t.id),
  ],
);

export const battleTactics = pgTable(
  "battle_tactics",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    cardId: integer("card_id")
      .notNull()
      .references(() => battleTacticCards.id, { onDelete: "cascade" }),
    tier: battleTacticTier("tier").notNull(),
    name: text("name").notNull(),
    condition: text("condition").notNull(),
  },
  (t) => [unique("battle_tactics_card_tier_unique").on(t.cardId, t.tier)],
);

export const lists = pgTable(
  "lists",
  {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  /** Stable import identity, so re-running the seed updates the same row. */
  sourceKey: text("source_key").notNull().unique(),
  name: text("name").notNull(),
  points: integer("points").notNull(),
  postedAt: timestamp("posted_at", { mode: "string" }),
  postedBy: text("posted_by"),
  sourceApp: text("source_app"),
  factionId: integer("faction_id")
    .notNull()
    .references(() => factions.id),
  battleFormation: text("battle_formation"),
  battleFormationPoints: integer("battle_formation_points"),
  armyOfRenown: text("army_of_renown"),
  spellLore: text("spell_lore"),
  prayerLore: text("prayer_lore"),
  manifestationLore: text("manifestation_lore"),
  manifestationLorePoints: integer("manifestation_lore_points"),
  factionTerrain: text("faction_terrain"),
  factionTerrainPoints: integer("faction_terrain_points"),
  drops: integer("drops"),
  wounds: integer("wounds"),
  handbookYear: text("handbook_year").references(() => handbooks.season),
  /** The pasted list text. Null for imported lists, which have no original. */
  rawText: text("raw_text"),
  /** Both null only for an imported list whose source records no tactics. */
  tacticCard1Id: integer("tactic_card_1_id"),
  tacticCard2Id: integer("tactic_card_2_id"),
  },
  (t) => [
    foreignKey({
      name: "lists_tactic_card_1_handbook_fk",
      columns: [t.handbookYear, t.tacticCard1Id],
      foreignColumns: [battleTacticCards.handbookYear, battleTacticCards.id],
    }),
    foreignKey({
      name: "lists_tactic_card_2_handbook_fk",
      columns: [t.handbookYear, t.tacticCard2Id],
      foreignColumns: [battleTacticCards.handbookYear, battleTacticCards.id],
    }),
    check(
      "lists_two_different_cards_check",
      sql`(${t.tacticCard1Id} IS NULL AND ${t.tacticCard2Id} IS NULL) OR (${t.tacticCard1Id} IS NOT NULL AND ${t.tacticCard2Id} IS NOT NULL AND ${t.tacticCard1Id} <> ${t.tacticCard2Id} AND ${t.handbookYear} IS NOT NULL)`,
    ),
  ],
);

export const listUnits = pgTable(
  "list_units",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    listId: integer("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    /** Order of the unit within the list as originally written. */
    position: integer("position").notNull(),
    /** 0 is the General's Regiment, n is Regiment n. */
    regimentIndex: integer("regiment_index").notNull(),
    regimentName: text("regiment_name").notNull(),
    name: text("name").notNull(),
    /** Null for units inside a Regiment of Renown, which is costed as a whole. */
    points: integer("points"),
    isGeneral: boolean("is_general").notNull().default(false),
    isReinforced: boolean("is_reinforced").notNull().default(false),
    kind: listUnitKind("kind").notNull().default("unit"),
    /** The canonical unit. The written name above is always kept as entered. */
    unitId: integer("unit_id").references(() => units.id, { onDelete: "set null" }),
    /** True on the entry where this unit first appeared in a confirmed game. */
    firstSeen: boolean("first_seen").notNull().default(false),
    /** The confirmed game of that first appearance. */
    firstSeenGameId: integer("first_seen_game_id").references(() => games.id, {
      onDelete: "set null",
    }),
    /** A first appearance of this loadout whose base_name had been seen before. */
    firstSeenNewVariant: boolean("first_seen_new_variant").notNull().default(false),
  },
  (t) => [
    unique("list_units_list_position_unique").on(t.listId, t.position),
    index("list_units_unit_idx").on(t.unitId),
  ],
);

export const unitEnhancements = pgTable("unit_enhancements", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  listUnitId: integer("list_unit_id")
    .notNull()
    .references(() => listUnits.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  points: integer("points"),
  /** True when the export already counted this cost in the unit's points. */
  includedInUnitPoints: boolean("included_in_unit_points")
    .notNull()
    .default(false),
});

export const listTactics = pgTable(
  "list_tactics",
  {
    listId: integer("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    tactic: text("tactic").notNull(),
    source: text("source"),
  },
  (t) => [primaryKey({ columns: [t.listId, t.tactic] })],
);

export const games = pgTable(
  "games",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** Stable import identity: league:<game number> or bgstats:<play uuid>. */
    sourceKey: text("source_key").unique(),
    /** League game number (1-20). Null for Spearhead games. */
    gameNumber: integer("game_number").unique(),
    playedOn: date("played_on", { mode: "string" }).notNull(),
    /** The date in the source, when it differs from when the game was played. */
    recordedOn: date("recorded_on", { mode: "string" }),
    mode: gameMode("mode").notNull(),
    pointsLevel: integer("points_level"),
    handbookYear: text("handbook_year").references(() => handbooks.season),
    battleplanId: integer("battleplan_id"),
    battleplanMatchConfidence: matchConfidence("battleplan_match_confidence"),
    battleplanMatchNotes: text("battleplan_match_notes"),
    firstPlayerId: integer("first_player_id").references(() => players.id),
    firstPlayerSource: text("first_player_source"),
    status: gameStatus("status").notNull().default("draft"),
    notes: text("notes"),
    source: text("source").notNull(),
    roundScoresSource: text("round_scores_source"),
    roundScoresNotes: text("round_scores_notes"),
    /** Set when an admin soft-deletes the game. Hidden from the public site. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: "games_battleplan_handbook_fk",
      columns: [t.handbookYear, t.battleplanId],
      foreignColumns: [battleplans.handbookYear, battleplans.id],
    }),
    check(
      "games_battleplan_needs_handbook_check",
      sql`${t.battleplanId} IS NULL OR ${t.handbookYear} IS NOT NULL`,
    ),
    check(
      "games_points_level_check",
      sql`${t.pointsLevel} IS NULL OR ${t.pointsLevel} IN (1000, 1250, 1500, 2000)`,
    ),
  ],
);

export const gamePlayers = pgTable(
  "game_players",
  {
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id),
    /** Null when the source has no usable faction for this player. */
    factionId: integer("faction_id").references(() => factions.id),
    /** The faction text exactly as the source recorded it. */
    recordedFaction: text("recorded_faction"),
    /** Null when the source recorded a result but no score. */
    score: integer("score"),
    isWinner: boolean("is_winner").notNull().default(false),
    isFirst: boolean("is_first").notNull().default(false),
    listId: integer("list_id").references(() => lists.id, {
      onDelete: "set null",
    }),
    listMatchConfidence: matchConfidence("list_match_confidence"),
    listMatchNotes: text("list_match_notes"),
    /** Per game, because one list can be played either side of a release. */
    rulesSource: rulesSource("rules_source"),
    /** When "manual", the importer never changes either rules source field. */
    rulesSourceBasis: rulesSourceBasis("rules_source_basis"),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.playerId] })],
);

export const rounds = pgTable(
  "rounds",
  {
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id),
    round: integer("round").notNull(),
    objectives: integer("objectives"),
    tactics: integer("tactics"),
    total: integer("total").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.playerId, t.round] }),
    check("rounds_round_check", sql`${t.round} BETWEEN 1 AND 5`),
  ],
);

export const tacticsScored = pgTable(
  "tactics_scored",
  {
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    playerId: integer("player_id")
      .notNull()
      .references(() => players.id),
    tactic: text("tactic").notNull(),
    round: integer("round").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.playerId, t.tactic, t.round] }),
    check("tactics_scored_round_check", sql`${t.round} BETWEEN 1 AND 5`),
  ],
);

export const screenshots = pgTable("screenshots", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  gameId: integer("game_id")
    .notNull()
    .references(() => games.id, { onDelete: "cascade" }),
  kind: screenshotKind("kind").notNull(),
  path: text("path").notNull(),
});

export const unitAliasStatus = pgEnum("unit_alias_status", [
  "normalised",
  "confirmed",
  "unmatched",
  "stale",
]);

/** Current reference data for hover cards. Never used for list points. */
export const unitStats = pgTable(
  "unit_stats",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    /** The source's stable id, so renames can be detected. */
    sourceId: text("source_id").notNull().unique(),
    unitKey: text("unit_key").notNull(),
    name: text("name").notNull(),
    faction: text("faction").notNull(),
    points: integer("points"),
    pointsByCatalogue: jsonb("points_by_catalogue")
      .$type<Record<string, number>>()
      .notNull(),
    stats: jsonb("stats").$type<UnitCoreStats>().notNull(),
    weapons: jsonb("weapons").$type<UnitWeapon[]>().notNull(),
    abilities: jsonb("abilities").$type<UnitAbility[]>().notNull(),
    keywords: text("keywords").array().notNull(),
    sourceUrl: text("source_url").notNull(),
    sourceCommit: text("source_commit").notNull(),
    sourceCommitDate: timestamp("source_commit_date", {
      withTimezone: true,
    }).notNull(),
    licence: text("licence").notNull(),
  },
  (t) => [index("unit_stats_unit_key_idx").on(t.unitKey)],
);

export const unitAliases = pgTable(
  "unit_aliases",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    faction: text("faction").notNull(),
    aliasKey: text("alias_key").notNull(),
    aliasName: text("alias_name").notNull(),
    targetSourceId: text("target_source_id"),
    status: unitAliasStatus("status").notNull(),
    closestSourceId: text("closest_source_id"),
    closestName: text("closest_name"),
  },
  (t) => [unique("unit_aliases_faction_key_unique").on(t.faction, t.aliasKey)],
);

export const unitDataVersions = pgTable("unit_data_versions", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  commitHash: text("commit_hash").notNull(),
  commitDate: timestamp("commit_date", { withTimezone: true }).notNull(),
  loadedAt: timestamp("loaded_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  sourceUrl: text("source_url").notNull(),
  licence: text("licence").notNull(),
  changeSummary: jsonb("change_summary").$type<UnitChangeSummary>().notNull(),
});

/** Failed-login counters. Keys are keyed hashes, so no IP address is stored. */
export const loginAttempts = pgTable("login_attempts", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  windowStartedAt: timestamp("window_started_at", {
    withTimezone: true,
  }).notNull(),
});

export const auditLog = pgTable("audit_log", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  who: text("who").notNull(),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
});

/** Site-wide settings an admin can change in /admin, one row per key. */
export const siteSettings = pgTable(
  "site_settings",
  {
    key: text("key").primaryKey(),
    value: text("value").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      "site_settings_points_scope_check",
      sql`${t.key} <> 'stats_default_points_scope' OR ${t.value} IN ('all', '2000_only')`,
    ),
  ],
);

export const heroSource = pgEnum("hero_source", ["unit_data", "manual"]);
export const unitNameAliasStatus = pgEnum("unit_name_alias_status", [
  "auto",
  "review",
  "confirmed",
]);

/**
 * Canonical Age of Sigmar units. Every full entry name is its own unit, so
 * loadouts such as "Infernal Cohort with Hashutite Spears" are separate rows.
 */
export const units = pgTable("units", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  name: text("name").notNull().unique(),
  factionId: integer("faction_id").references(() => factions.id),
  /** The text before " with ". Only for grouping variants, never for counting. */
  baseName: text("base_name"),
  /** Null until known. Never guessed. */
  isHero: boolean("is_hero"),
  heroSource: heroSource("hero_source"),
  notes: text("notes"),
});

/** Every written spelling, matched by a key that ignores case and spacing. */
export const unitNameAliases = pgTable("unit_name_aliases", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  aliasKey: text("alias_key").notNull().unique(),
  aliasName: text("alias_name").notNull(),
  unitId: integer("unit_id")
    .notNull()
    .references(() => units.id, { onDelete: "cascade" }),
  /** auto: same key. review: a likely typo, waiting for an admin. confirmed: set by an admin. */
  status: unitNameAliasStatus("status").notNull(),
  reason: text("reason"),
});

/** open: lists being submitted. confirmed: battleplan chosen, waiting for scores. */
export const plannedGameStatus = pgEnum("planned_game_status", ["open", "confirmed", "completed", "cancelled"]);

/**
 * A game planned before it is played. It never counts in stats: when it is
 * scored, `saveGame` creates an ordinary confirmed game and `game_id` points to it.
 */
export const plannedGames = pgTable("planned_games", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  scheduledOn: date("scheduled_on", { mode: "string" }).notNull(),
  pointsLevel: integer("points_level").notNull().default(2000),
  handbookYear: text("handbook_year")
    .notNull()
    .references(() => handbooks.season),
  battleplanId: integer("battleplan_id").references(() => battleplans.id),
  status: plannedGameStatus("status").notNull().default("open"),
  gameId: integer("game_id").references(() => games.id),
  /** Passed to saveGame, so scoring the same planned game twice creates one game. */
  draftId: text("draft_id").notNull().unique(),
  /** How the scores saved during the game are recorded: split, totals or manual. */
  scoring: text("scoring").notNull().default("split"),
  firstPlayerId: integer("first_player_id").references(() => players.id),
  /** The latest battle round reached (6 once all are scored), so correcting an old round doesn't restart the counters. */
  highestRound: integer("highest_round").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // Only one game can be planned at a time.
  uniqueIndex("planned_games_one_active")
    .on(sql`(true)`)
    .where(sql`${t.status} IN ('open', 'confirmed')`),
]);

/** One player's side of a planned game. The list stays hidden until both seats are locked. */
export const plannedGameSeats = pgTable(
  "planned_game_seats",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    plannedGameId: integer("planned_game_id")
      .notNull()
      .references(() => plannedGames.id, { onDelete: "cascade" }),
    seat: integer("seat").notNull(),
    playerId: integer("player_id").references(() => players.id),
    factionId: integer("faction_id").references(() => factions.id),
    listText: text("list_text"),
    tacticCard1Id: integer("tactic_card_1_id").references(() => battleTacticCards.id),
    tacticCard2Id: integer("tactic_card_2_id").references(() => battleTacticCards.id),
    /** SHA-256 of the token in the locking phone's cookie. Only that phone can unlock. */
    lockTokenHash: text("lock_token_hash"),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    /** Scores saved as the game is played. A blank round is unscored, 0 is scored. */
    rounds: jsonb("rounds")
      .$type<{ objectives: number | null; tactics: number | null; total: number | null }[]>()
      .notNull()
      .default(sql`'[{"objectives":null,"tactics":null,"total":null},{"objectives":null,"tactics":null,"total":null},{"objectives":null,"tactics":null,"total":null},{"objectives":null,"tactics":null,"total":null},{"objectives":null,"tactics":null,"total":null}]'::jsonb`),
    tacticsScored: jsonb("tactics_scored").$type<{ tactic: string; round: number }[]>().notNull().default(sql`'[]'::jsonb`),
    /** In-game counters by key, such as command_points and fury_level. */
    trackers: jsonb("trackers").$type<Record<string, number>>().notNull().default(sql`'{}'::jsonb`),
  },
  (t) => [
    unique("planned_game_seats_seat_unique").on(t.plannedGameId, t.seat),
    check("planned_game_seats_seat_check", sql`${t.seat} IN (1, 2)`),
  ],
);
