CREATE TABLE IF NOT EXISTS "trade_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"level" text NOT NULL,
	"intent_key" text,
	"user_id" text,
	"company_id" text,
	"step" text NOT NULL,
	"status" text NOT NULL,
	"code" text,
	"tx_hash" text,
	"message" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "trade_events_at_idx" ON "trade_events" USING btree ("at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "trade_events_intent_idx" ON "trade_events" USING btree ("intent_key");
