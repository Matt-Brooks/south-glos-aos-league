CREATE TYPE "public"."unit_alias_status" AS ENUM('normalised', 'confirmed', 'unmatched', 'stale');--> statement-breakpoint
CREATE TABLE "unit_aliases" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "unit_aliases_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"faction" text NOT NULL,
	"alias_key" text NOT NULL,
	"alias_name" text NOT NULL,
	"target_source_id" text,
	"status" "unit_alias_status" NOT NULL,
	"closest_source_id" text,
	"closest_name" text,
	CONSTRAINT "unit_aliases_faction_key_unique" UNIQUE("faction","alias_key")
);
--> statement-breakpoint
CREATE TABLE "unit_data_versions" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "unit_data_versions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"commit_hash" text NOT NULL,
	"commit_date" timestamp with time zone NOT NULL,
	"loaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"source_url" text NOT NULL,
	"licence" text NOT NULL,
	"change_summary" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "unit_stats" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "unit_stats_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"source_id" text NOT NULL,
	"unit_key" text NOT NULL,
	"name" text NOT NULL,
	"faction" text NOT NULL,
	"points" integer,
	"points_by_catalogue" jsonb NOT NULL,
	"stats" jsonb NOT NULL,
	"weapons" jsonb NOT NULL,
	"abilities" jsonb NOT NULL,
	"keywords" text[] NOT NULL,
	"source_url" text NOT NULL,
	"source_commit" text NOT NULL,
	"source_commit_date" timestamp with time zone NOT NULL,
	"licence" text NOT NULL,
	CONSTRAINT "unit_stats_source_id_unique" UNIQUE("source_id")
);
--> statement-breakpoint
CREATE INDEX "unit_stats_unit_key_idx" ON "unit_stats" USING btree ("unit_key");