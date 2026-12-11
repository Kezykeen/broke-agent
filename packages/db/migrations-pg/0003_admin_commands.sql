CREATE TABLE IF NOT EXISTS "admin_commands" (
	"id" text PRIMARY KEY NOT NULL,
	"command" text NOT NULL,
	"args" jsonb NOT NULL,
	"status" text NOT NULL,
	"requested_by" text NOT NULL,
	"requested_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"output" jsonb,
	"error" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_commands_status_idx" ON "admin_commands" USING btree ("status","requested_at");
