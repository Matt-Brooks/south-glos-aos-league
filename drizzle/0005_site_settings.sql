CREATE TABLE "site_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_settings_points_scope_check" CHECK ("site_settings"."key" <> 'stats_default_points_scope' OR "site_settings"."value" IN ('all', '2000_only'))
);
