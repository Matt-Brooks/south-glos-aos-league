CREATE TYPE "public"."game_mode" AS ENUM('standard', 'spearhead');--> statement-breakpoint
CREATE TYPE "public"."game_status" AS ENUM('draft', 'confirmed');--> statement-breakpoint
CREATE TYPE "public"."list_unit_kind" AS ENUM('unit', 'renown_regiment', 'renown_unit');--> statement-breakpoint
CREATE TYPE "public"."match_confidence" AS ENUM('High', 'Medium', 'Low', 'None');--> statement-breakpoint
CREATE TYPE "public"."screenshot_kind" AS ENUM('plan', 'score');--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "audit_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"who" text NOT NULL,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "battleplans" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "battleplans_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"handbook_year" text NOT NULL,
	"notes" text,
	CONSTRAINT "battleplans_name_year_unique" UNIQUE("name","handbook_year")
);
--> statement-breakpoint
CREATE TABLE "factions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "factions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"aliases" text[] DEFAULT '{}'::text[] NOT NULL,
	CONSTRAINT "factions_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "game_players" (
	"game_id" integer NOT NULL,
	"player_id" integer NOT NULL,
	"faction_id" integer,
	"recorded_faction" text,
	"score" integer,
	"is_winner" boolean DEFAULT false NOT NULL,
	"is_first" boolean DEFAULT false NOT NULL,
	"list_id" integer,
	"list_match_confidence" "match_confidence",
	"list_match_notes" text,
	CONSTRAINT "game_players_game_id_player_id_pk" PRIMARY KEY("game_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "games_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"source_key" text,
	"game_number" integer,
	"played_on" date NOT NULL,
	"recorded_on" date,
	"mode" "game_mode" NOT NULL,
	"points_level" integer,
	"handbook_year" text,
	"battleplan_id" integer,
	"battleplan_match_confidence" "match_confidence",
	"battleplan_match_notes" text,
	"first_player_id" integer,
	"first_player_source" text,
	"status" "game_status" DEFAULT 'draft' NOT NULL,
	"notes" text,
	"source" text NOT NULL,
	"round_scores_source" text,
	"round_scores_notes" text,
	CONSTRAINT "games_source_key_unique" UNIQUE("source_key"),
	CONSTRAINT "games_game_number_unique" UNIQUE("game_number"),
	CONSTRAINT "games_points_level_check" CHECK ("games"."points_level" IS NULL OR "games"."points_level" IN (1000, 1250, 1500, 2000))
);
--> statement-breakpoint
CREATE TABLE "list_tactics" (
	"list_id" integer NOT NULL,
	"tactic" text NOT NULL,
	"source" text,
	CONSTRAINT "list_tactics_list_id_tactic_pk" PRIMARY KEY("list_id","tactic")
);
--> statement-breakpoint
CREATE TABLE "list_units" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "list_units_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"list_id" integer NOT NULL,
	"position" integer NOT NULL,
	"regiment_index" integer NOT NULL,
	"regiment_name" text NOT NULL,
	"name" text NOT NULL,
	"points" integer,
	"is_general" boolean DEFAULT false NOT NULL,
	"is_reinforced" boolean DEFAULT false NOT NULL,
	"kind" "list_unit_kind" DEFAULT 'unit' NOT NULL,
	CONSTRAINT "list_units_list_position_unique" UNIQUE("list_id","position")
);
--> statement-breakpoint
CREATE TABLE "lists" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "lists_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"source_key" text NOT NULL,
	"name" text NOT NULL,
	"points" integer NOT NULL,
	"posted_at" timestamp,
	"posted_by" text,
	"source_app" text,
	"faction_id" integer NOT NULL,
	"battle_formation" text,
	"battle_formation_points" integer,
	"army_of_renown" text,
	"spell_lore" text,
	"prayer_lore" text,
	"manifestation_lore" text,
	"manifestation_lore_points" integer,
	"faction_terrain" text,
	"faction_terrain_points" integer,
	"drops" integer,
	"wounds" integer,
	"handbook_year" text,
	CONSTRAINT "lists_source_key_unique" UNIQUE("source_key")
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "players_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"is_league_member" boolean DEFAULT false NOT NULL,
	"is_stand_in" boolean DEFAULT false NOT NULL,
	CONSTRAINT "players_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"game_id" integer NOT NULL,
	"player_id" integer NOT NULL,
	"round" integer NOT NULL,
	"objectives" integer,
	"tactics" integer,
	"total" integer NOT NULL,
	CONSTRAINT "rounds_game_id_player_id_round_pk" PRIMARY KEY("game_id","player_id","round"),
	CONSTRAINT "rounds_round_check" CHECK ("rounds"."round" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "screenshots" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "screenshots_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"game_id" integer NOT NULL,
	"kind" "screenshot_kind" NOT NULL,
	"path" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tactics_scored" (
	"game_id" integer NOT NULL,
	"player_id" integer NOT NULL,
	"tactic" text NOT NULL,
	"round" integer NOT NULL,
	CONSTRAINT "tactics_scored_game_id_player_id_tactic_round_pk" PRIMARY KEY("game_id","player_id","tactic","round"),
	CONSTRAINT "tactics_scored_round_check" CHECK ("tactics_scored"."round" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE TABLE "unit_enhancements" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "unit_enhancements_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"list_unit_id" integer NOT NULL,
	"name" text NOT NULL,
	"points" integer,
	"included_in_unit_points" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "game_players" ADD CONSTRAINT "game_players_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_players" ADD CONSTRAINT "game_players_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_players" ADD CONSTRAINT "game_players_faction_id_factions_id_fk" FOREIGN KEY ("faction_id") REFERENCES "public"."factions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_players" ADD CONSTRAINT "game_players_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."lists"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_battleplan_id_battleplans_id_fk" FOREIGN KEY ("battleplan_id") REFERENCES "public"."battleplans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_first_player_id_players_id_fk" FOREIGN KEY ("first_player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_tactics" ADD CONSTRAINT "list_tactics_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_units" ADD CONSTRAINT "list_units_list_id_lists_id_fk" FOREIGN KEY ("list_id") REFERENCES "public"."lists"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lists" ADD CONSTRAINT "lists_faction_id_factions_id_fk" FOREIGN KEY ("faction_id") REFERENCES "public"."factions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "screenshots" ADD CONSTRAINT "screenshots_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tactics_scored" ADD CONSTRAINT "tactics_scored_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tactics_scored" ADD CONSTRAINT "tactics_scored_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_enhancements" ADD CONSTRAINT "unit_enhancements_list_unit_id_list_units_id_fk" FOREIGN KEY ("list_unit_id") REFERENCES "public"."list_units"("id") ON DELETE cascade ON UPDATE no action;