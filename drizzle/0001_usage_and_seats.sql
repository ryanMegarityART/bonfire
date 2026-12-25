CREATE TABLE "bonfire"."counters" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bonfire"."searches" (
	"query" text PRIMARY KEY NOT NULL,
	"tracks" jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bonfire"."seats" (
	"code" text NOT NULL,
	"member_id" text NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	CONSTRAINT "seats_code_member_id_pk" PRIMARY KEY("code","member_id")
);
--> statement-breakpoint
ALTER TABLE "bonfire"."seats" ADD CONSTRAINT "seats_code_rooms_code_fk" FOREIGN KEY ("code") REFERENCES "bonfire"."rooms"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "counters_expires_at_idx" ON "bonfire"."counters" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "searches_expires_at_idx" ON "bonfire"."searches" USING btree ("expires_at");