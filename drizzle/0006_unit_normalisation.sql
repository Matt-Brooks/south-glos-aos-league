CREATE TYPE "public"."hero_source" AS ENUM('unit_data', 'manual');--> statement-breakpoint
CREATE TYPE "public"."unit_name_alias_status" AS ENUM('auto', 'review', 'confirmed');--> statement-breakpoint
CREATE TABLE "unit_name_aliases" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "unit_name_aliases_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"alias_key" text NOT NULL,
	"alias_name" text NOT NULL,
	"unit_id" integer NOT NULL,
	"status" "unit_name_alias_status" NOT NULL,
	"reason" text,
	CONSTRAINT "unit_name_aliases_alias_key_unique" UNIQUE("alias_key")
);
--> statement-breakpoint
CREATE TABLE "units" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "units_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"faction_id" integer,
	"base_name" text,
	"is_hero" boolean,
	"hero_source" "hero_source",
	"notes" text,
	CONSTRAINT "units_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "list_units" ADD COLUMN "unit_id" integer;--> statement-breakpoint
ALTER TABLE "list_units" ADD COLUMN "first_seen" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "list_units" ADD COLUMN "first_seen_game_id" integer;--> statement-breakpoint
ALTER TABLE "list_units" ADD COLUMN "first_seen_new_variant" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "unit_name_aliases" ADD CONSTRAINT "unit_name_aliases_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_faction_id_factions_id_fk" FOREIGN KEY ("faction_id") REFERENCES "public"."factions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_units" ADD CONSTRAINT "list_units_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "list_units" ADD CONSTRAINT "list_units_first_seen_game_id_games_id_fk" FOREIGN KEY ("first_seen_game_id") REFERENCES "public"."games"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "list_units_unit_idx" ON "list_units" USING btree ("unit_id");