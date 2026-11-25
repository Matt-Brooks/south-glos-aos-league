CREATE TYPE "public"."planned_game_status" AS ENUM('open', 'confirmed', 'completed', 'cancelled');--> statement-breakpoint
CREATE TABLE "planned_game_seats" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "planned_game_seats_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"planned_game_id" integer NOT NULL,
	"seat" integer NOT NULL,
	"player_id" integer,
	"faction_id" integer,
	"list_text" text,
	"tactic_card_1_id" integer,
	"tactic_card_2_id" integer,
	"lock_token_hash" text,
	"locked_at" timestamp with time zone,
	CONSTRAINT "planned_game_seats_seat_unique" UNIQUE("planned_game_id","seat"),
	CONSTRAINT "planned_game_seats_seat_check" CHECK ("planned_game_seats"."seat" IN (1, 2))
);
--> statement-breakpoint
CREATE TABLE "planned_games" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "planned_games_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"scheduled_on" date NOT NULL,
	"points_level" integer DEFAULT 2000 NOT NULL,
	"handbook_year" text NOT NULL,
	"battleplan_id" integer,
	"status" "planned_game_status" DEFAULT 'open' NOT NULL,
	"game_id" integer,
	"draft_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planned_games_draft_id_unique" UNIQUE("draft_id")
);
--> statement-breakpoint
ALTER TABLE "planned_game_seats" ADD CONSTRAINT "planned_game_seats_planned_game_id_planned_games_id_fk" FOREIGN KEY ("planned_game_id") REFERENCES "public"."planned_games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_game_seats" ADD CONSTRAINT "planned_game_seats_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_game_seats" ADD CONSTRAINT "planned_game_seats_faction_id_factions_id_fk" FOREIGN KEY ("faction_id") REFERENCES "public"."factions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_game_seats" ADD CONSTRAINT "planned_game_seats_tactic_card_1_id_battle_tactic_cards_id_fk" FOREIGN KEY ("tactic_card_1_id") REFERENCES "public"."battle_tactic_cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_game_seats" ADD CONSTRAINT "planned_game_seats_tactic_card_2_id_battle_tactic_cards_id_fk" FOREIGN KEY ("tactic_card_2_id") REFERENCES "public"."battle_tactic_cards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_games" ADD CONSTRAINT "planned_games_handbook_year_handbooks_season_fk" FOREIGN KEY ("handbook_year") REFERENCES "public"."handbooks"("season") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_games" ADD CONSTRAINT "planned_games_battleplan_id_battleplans_id_fk" FOREIGN KEY ("battleplan_id") REFERENCES "public"."battleplans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_games" ADD CONSTRAINT "planned_games_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "planned_games_one_active" ON "planned_games" USING btree ((true)) WHERE "planned_games"."status" IN ('open', 'confirmed');