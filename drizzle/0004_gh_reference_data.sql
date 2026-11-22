CREATE TYPE "public"."battle_tactic_tier" AS ENUM('affray', 'strike', 'domination');--> statement-breakpoint
CREATE TABLE "battle_tactic_cards" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "battle_tactic_cards_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"handbook_year" text NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "battle_tactic_cards_name_year_unique" UNIQUE("name","handbook_year"),
	CONSTRAINT "battle_tactic_cards_year_id_unique" UNIQUE("handbook_year","id")
);
--> statement-breakpoint
CREATE TABLE "battle_tactics" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "battle_tactics_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"card_id" integer NOT NULL,
	"tier" "battle_tactic_tier" NOT NULL,
	"name" text NOT NULL,
	"condition" text NOT NULL,
	CONSTRAINT "battle_tactics_card_tier_unique" UNIQUE("card_id","tier")
);
--> statement-breakpoint
CREATE TABLE "handbooks" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "handbooks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"slug" text NOT NULL,
	"season" text NOT NULL,
	"name" text NOT NULL,
	"realm_theme" text,
	"legal_from" date NOT NULL,
	"legal_from_note" text,
	"battleplan_selection" text,
	CONSTRAINT "handbooks_slug_unique" UNIQUE("slug"),
	CONSTRAINT "handbooks_season_unique" UNIQUE("season")
);
--> statement-breakpoint
ALTER TABLE "games" DROP CONSTRAINT "games_battleplan_id_battleplans_id_fk";
--> statement-breakpoint
ALTER TABLE "battleplans" ADD COLUMN "table_number" integer;--> statement-breakpoint
ALTER TABLE "battleplans" ADD COLUMN "d6" integer;--> statement-breakpoint
ALTER TABLE "battleplans" ADD COLUMN "underdog_rule" text;--> statement-breakpoint
ALTER TABLE "lists" ADD COLUMN "tactic_card_1_id" integer;--> statement-breakpoint
ALTER TABLE "lists" ADD COLUMN "tactic_card_2_id" integer;--> statement-breakpoint
-- Existing rows are matched to the reference data here. The importer keeps it current afterwards.
INSERT INTO "handbooks" ("slug", "season", "name", "realm_theme", "legal_from", "legal_from_note", "battleplan_selection") VALUES
  ('ghb-2025-26', '2025-26', 'General''s Handbook 2025-26', 'Ghyran (Scourge of Ghyran)', '2025-06-11', 'Warhammer Age of Sigmar app content from 11 June 2025 per Warhammer Community; exact shelf date not verified', 'Roll a D6: 1-3 use table 1, 4-6 use table 2; roll again on that table'),
  ('ghb-2026-27', '2026-27', 'General''s Handbook 2026-27', 'Aqshy (fury and rage)', '2026-07-04', 'Shelf date 4 July 2026; pre-order 20 June 2026', 'Roll a D6: 1-3 use table 1, 4-6 use table 2; roll again on that table');--> statement-breakpoint
INSERT INTO "battleplans" ("name", "handbook_year", "table_number", "d6", "underdog_rule") VALUES
  ('Passing Seasons', '2025-26', 1, 1, 'Rounds 2 and 4: may use Burgeoning Rejuvenation. Rounds 3 and 5: Powerful Resurgence applies.'),
  ('Paths of the Fey', '2025-26', 1, 2, 'Must use The Spirit Paths Open. Both players may use Stumbling Forth.'),
  ('Roiling Roots', '2025-26', 1, 3, 'Must use Tangling Tendrils.'),
  ('Cyclic Shifts', '2025-26', 1, 4, 'May use Unpredictable Evolution.'),
  ('Surge of Slaughter', '2025-26', 1, 5, 'May use Defence of the Realm.'),
  ('Linked Ley Lines', '2025-26', 1, 6, 'Army has Rooted in the Realm and Full of Life.'),
  ('Noxious Nexus', '2025-26', 2, 1, 'May use Caustic Sap.'),
  ('The Liferoots', '2025-26', 2, 2, 'May use Life Begets Life.'),
  ('Bountiful Equinox', '2025-26', 2, 3, NULL),
  ('Lifecycle', '2025-26', 2, 4, NULL),
  ('Creeping Corruption', '2025-26', 2, 5, NULL),
  ('Grasp of Thorns', '2025-26', 2, 6, NULL),
  ('Into the Fire', '2026-27', 1, 1, 'While you are the underdog, your army has the Determined Defenders ability.'),
  ('Bloodstained Coasts', '2026-27', 1, 2, NULL),
  ('Avalanche of Ash', '2026-27', 1, 3, 'If you are the underdog, you must use the Collapsing Pass ability.'),
  ('Caverns of Slaughter', '2026-27', 1, 4, 'If you are the underdog, you can use the Shifting Passages ability.'),
  ('What''s Yours Is Ours', '2026-27', 1, 5, 'If you are the underdog, you can use the All the Rage ability.'),
  ('Hidden Under Ash-Clouds', '2026-27', 1, 6, 'At the start of each battle round, the underdog picks whether the ash-clouds are low-lying.'),
  ('Warped Ruins', '2026-27', 2, 1, NULL),
  ('Curse of the Gnaw', '2026-27', 2, 2, NULL),
  ('Seize the Embers', '2026-27', 2, 3, NULL),
  ('Treacherous Ground', '2026-27', 2, 4, NULL),
  ('Escape from the Coast', '2026-27', 2, 5, NULL),
  ('Power of the Realms', '2026-27', 2, 6, NULL)
ON CONFLICT ("name", "handbook_year") DO UPDATE SET
  "table_number" = excluded."table_number", "d6" = excluded."d6", "underdog_rule" = excluded."underdog_rule";--> statement-breakpoint
UPDATE "games" SET "battleplan_id" = (SELECT "id" FROM "battleplans" WHERE "name" = 'What''s Yours Is Ours' AND "handbook_year" = '2026-27')
WHERE "battleplan_id" IN (SELECT "id" FROM "battleplans" WHERE "name" = 'What''s Yours is Ours' AND "handbook_year" = '2026-27');--> statement-breakpoint
DELETE FROM "battleplans" WHERE "name" = 'What''s Yours is Ours' AND "handbook_year" = '2026-27';--> statement-breakpoint
DO $$
DECLARE problem text;
BEGIN
  SELECT string_agg("name" || ' (' || "handbook_year" || ')', ', ') INTO problem FROM "battleplans" WHERE "table_number" IS NULL;
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'Battleplans not in data/gh_battleplans_and_tactics.json: %. Fix or remove them, then migrate again.', problem;
  END IF;
  SELECT string_agg(DISTINCT "handbook_year", ', ') INTO problem FROM (
    SELECT "handbook_year" FROM "games" UNION ALL SELECT "handbook_year" FROM "lists"
  ) used WHERE "handbook_year" IS NOT NULL AND "handbook_year" NOT IN (SELECT "season" FROM "handbooks");
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'Games or lists use unknown handbook years: %.', problem;
  END IF;
  SELECT string_agg('game ' || g."id", ', ') INTO problem FROM "games" g
    JOIN "battleplans" b ON b."id" = g."battleplan_id"
    WHERE g."handbook_year" IS DISTINCT FROM b."handbook_year";
  IF problem IS NOT NULL THEN
    RAISE EXCEPTION 'Battleplan is from a different handbook on: %.', problem;
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "battleplans" ALTER COLUMN "table_number" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "battleplans" ALTER COLUMN "d6" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "battle_tactic_cards" ADD CONSTRAINT "battle_tactic_cards_handbook_year_handbooks_season_fk" FOREIGN KEY ("handbook_year") REFERENCES "public"."handbooks"("season") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "battle_tactics" ADD CONSTRAINT "battle_tactics_card_id_battle_tactic_cards_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."battle_tactic_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "battleplans" ADD CONSTRAINT "battleplans_handbook_year_handbooks_season_fk" FOREIGN KEY ("handbook_year") REFERENCES "public"."handbooks"("season") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_handbook_year_handbooks_season_fk" FOREIGN KEY ("handbook_year") REFERENCES "public"."handbooks"("season") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "battleplans" ADD CONSTRAINT "battleplans_year_id_unique" UNIQUE("handbook_year","id");--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_battleplan_handbook_fk" FOREIGN KEY ("handbook_year","battleplan_id") REFERENCES "public"."battleplans"("handbook_year","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lists" ADD CONSTRAINT "lists_handbook_year_handbooks_season_fk" FOREIGN KEY ("handbook_year") REFERENCES "public"."handbooks"("season") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lists" ADD CONSTRAINT "lists_tactic_card_1_handbook_fk" FOREIGN KEY ("handbook_year","tactic_card_1_id") REFERENCES "public"."battle_tactic_cards"("handbook_year","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lists" ADD CONSTRAINT "lists_tactic_card_2_handbook_fk" FOREIGN KEY ("handbook_year","tactic_card_2_id") REFERENCES "public"."battle_tactic_cards"("handbook_year","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "battleplans" ADD CONSTRAINT "battleplans_d6_check" CHECK ("battleplans"."d6" BETWEEN 1 AND 6);--> statement-breakpoint
ALTER TABLE "battleplans" ADD CONSTRAINT "battleplans_table_check" CHECK ("battleplans"."table_number" >= 1);--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_battleplan_needs_handbook_check" CHECK ("games"."battleplan_id" IS NULL OR "games"."handbook_year" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "lists" ADD CONSTRAINT "lists_two_different_cards_check" CHECK (("lists"."tactic_card_1_id" IS NULL AND "lists"."tactic_card_2_id" IS NULL) OR ("lists"."tactic_card_1_id" IS NOT NULL AND "lists"."tactic_card_2_id" IS NOT NULL AND "lists"."tactic_card_1_id" <> "lists"."tactic_card_2_id" AND "lists"."handbook_year" IS NOT NULL));