ALTER TABLE "planned_game_seats" ADD COLUMN "rounds" jsonb DEFAULT '[{"objectives":null,"tactics":null,"total":null},{"objectives":null,"tactics":null,"total":null},{"objectives":null,"tactics":null,"total":null},{"objectives":null,"tactics":null,"total":null},{"objectives":null,"tactics":null,"total":null}]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "planned_game_seats" ADD COLUMN "tactics_scored" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "planned_game_seats" ADD COLUMN "trackers" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "planned_games" ADD COLUMN "scoring" text DEFAULT 'split' NOT NULL;--> statement-breakpoint
ALTER TABLE "planned_games" ADD COLUMN "first_player_id" integer;--> statement-breakpoint
ALTER TABLE "planned_games" ADD CONSTRAINT "planned_games_first_player_id_players_id_fk" FOREIGN KEY ("first_player_id") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;