CREATE TYPE "public"."rules_source" AS ENUM('index', 'battletome');--> statement-breakpoint
CREATE TYPE "public"."rules_source_basis" AS ENUM('date_comparison', 'manual');--> statement-breakpoint
CREATE TABLE "faction_releases" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "faction_releases_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"faction_id" integer NOT NULL,
	"battletome_release" date NOT NULL,
	"notes" text,
	"edition" integer NOT NULL,
	CONSTRAINT "faction_releases_faction_edition_unique" UNIQUE("faction_id","edition")
);
--> statement-breakpoint
ALTER TABLE "game_players" ADD COLUMN "rules_source" "rules_source";--> statement-breakpoint
ALTER TABLE "game_players" ADD COLUMN "rules_source_basis" "rules_source_basis";--> statement-breakpoint
ALTER TABLE "faction_releases" ADD CONSTRAINT "faction_releases_faction_id_factions_id_fk" FOREIGN KEY ("faction_id") REFERENCES "public"."factions"("id") ON DELETE no action ON UPDATE no action;