CREATE TABLE "bonfire"."pairings" (
	"code" text PRIMARY KEY NOT NULL,
	"screen_id" text NOT NULL,
	"room" text,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "pairings_screen_id_unique" UNIQUE("screen_id")
);
--> statement-breakpoint
ALTER TABLE "bonfire"."rooms" ADD COLUMN "position" jsonb;--> statement-breakpoint
CREATE INDEX "pairings_expires_at_idx" ON "bonfire"."pairings" USING btree ("expires_at");