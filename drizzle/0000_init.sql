-- IF NOT EXISTS: "factory db provision bonfire" pre-creates the schema, owned by bonfire_app.
CREATE SCHEMA IF NOT EXISTS "bonfire";
--> statement-breakpoint
CREATE TABLE "bonfire"."rooms" (
	"code" text PRIMARY KEY NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "rooms_updated_at_idx" ON "bonfire"."rooms" USING btree ("updated_at");