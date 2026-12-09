CREATE TABLE "api_usage" (
	"source" text NOT NULL,
	"day" date NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "api_usage_source_day_pk" PRIMARY KEY("source","day")
);
--> statement-breakpoint
CREATE TABLE "bucket_allocations" (
	"bucket_id" text NOT NULL,
	"company_id" text NOT NULL,
	"pct" double precision NOT NULL,
	"cash_left" numeric(78, 0) NOT NULL,
	"token_held" numeric(78, 0) NOT NULL,
	CONSTRAINT "bucket_allocations_bucket_id_company_id_pk" PRIMARY KEY("bucket_id","company_id")
);
--> statement-breakpoint
CREATE TABLE "buckets" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"usdc_total" numeric(78, 0) NOT NULL,
	"risk" text NOT NULL,
	"automation" text NOT NULL,
	"permission" jsonb NOT NULL,
	"status" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chain_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"kind" text NOT NULL,
	"data" jsonb NOT NULL,
	"detected_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "claim_clusters" (
	"id" text PRIMARY KEY NOT NULL,
	"company_id" text NOT NULL,
	"claim" text NOT NULL,
	"claim_type" text NOT NULL,
	"direction" integer NOT NULL,
	"confidence" double precision NOT NULL,
	"sources" jsonb NOT NULL,
	"primary_match" double precision NOT NULL,
	"market_confirmation" double precision NOT NULL,
	"relevance" double precision NOT NULL,
	"factors" jsonb NOT NULL,
	"validity" double precision NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "companies" (
	"id" text PRIMARY KEY NOT NULL,
	"ticker" text NOT NULL,
	"isin" text NOT NULL,
	"name" text NOT NULL,
	"aliases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cik" integer,
	"status" text NOT NULL,
	"market_cap" double precision,
	"rank" integer,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "corporate_actions" (
	"symbol" text NOT NULL,
	"date" date NOT NULL,
	"kind" text NOT NULL,
	"value" double precision NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "corporate_actions_symbol_date_kind_pk" PRIMARY KEY("symbol","date","kind")
);
--> statement-breakpoint
CREATE TABLE "data_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"body" jsonb NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "earnings_events" (
	"symbol" text NOT NULL,
	"date" date NOT NULL,
	"reported_eps" double precision,
	"estimated_eps" double precision,
	"surprise_pct" double precision,
	"source" text NOT NULL,
	CONSTRAINT "earnings_events_symbol_date_pk" PRIMARY KEY("symbol","date")
);
--> statement-breakpoint
CREATE TABLE "event_sensitivity" (
	"company_id" text NOT NULL,
	"claim_type" text NOT NULL,
	"as_of" date NOT NULL,
	"n" integer NOT NULL,
	"mean_1d" double precision,
	"sd_1d" double precision,
	"mean_5d" double precision,
	"sd_5d" double precision,
	"mean_abs_1d" double precision,
	"normal_abs_1d" double precision,
	"relevance" double precision NOT NULL,
	"source" text NOT NULL,
	CONSTRAINT "event_sensitivity_company_id_claim_type_as_of_pk" PRIMARY KEY("company_id","claim_type","as_of")
);
--> statement-breakpoint
CREATE TABLE "fundamentals" (
	"company_id" text NOT NULL,
	"concept" text NOT NULL,
	"period_end" date NOT NULL,
	"filed" date NOT NULL,
	"form" text NOT NULL,
	"value" double precision NOT NULL,
	"unit" text NOT NULL,
	CONSTRAINT "fundamentals_company_id_concept_period_end_filed_pk" PRIMARY KEY("company_id","concept","period_end","filed")
);
--> statement-breakpoint
CREATE TABLE "metrics" (
	"symbol" text NOT NULL,
	"date" date NOT NULL,
	"close" double precision NOT NULL,
	"ma50" double precision,
	"ma200" double precision,
	"ret12m" double precision,
	"vol30" double precision,
	"vol90" double precision,
	"drawdown" double precision,
	"beta" double precision,
	"avg_volume30" double precision,
	"daily_move_sd" double precision,
	CONSTRAINT "metrics_symbol_date_pk" PRIMARY KEY("symbol","date")
);
--> statement-breakpoint
CREATE TABLE "news_scores" (
	"company_id" text NOT NULL,
	"run_id" text NOT NULL,
	"gate" integer NOT NULL,
	"s" double precision NOT NULL,
	"e" double precision NOT NULL,
	"d" double precision NOT NULL,
	"cluster_ids" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "news_scores_company_id_run_id_gate_pk" PRIMARY KEY("company_id","run_id","gate")
);
--> statement-breakpoint
CREATE TABLE "order_intents" (
	"key" text PRIMARY KEY NOT NULL,
	"bucket_id" text NOT NULL,
	"company_id" text NOT NULL,
	"action" text NOT NULL,
	"usdc_amount" numeric(78, 0),
	"token_amount" numeric(78, 0),
	"route" text NOT NULL,
	"stock_score_id" text NOT NULL,
	"inputs" text NOT NULL,
	"inputs_hash" text NOT NULL,
	"trace" jsonb NOT NULL,
	"reason" text,
	"state" text NOT NULL,
	"engine_version" text NOT NULL,
	"run_date" date NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "prices" (
	"symbol" text NOT NULL,
	"date" date NOT NULL,
	"open" double precision,
	"high" double precision,
	"low" double precision,
	"close" double precision NOT NULL,
	"volume" double precision,
	"source" text NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "prices_symbol_date_pk" PRIMARY KEY("symbol","date")
);
--> statement-breakpoint
CREATE TABLE "research_signals" (
	"company_id" text NOT NULL,
	"date" date NOT NULL,
	"signal_version" text NOT NULL,
	"r" double precision NOT NULL,
	"components" jsonb NOT NULL,
	"metrics" jsonb NOT NULL,
	"event_sensitivity" jsonb NOT NULL,
	CONSTRAINT "research_signals_company_id_date_signal_version_pk" PRIMARY KEY("company_id","date","signal_version")
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" text PRIMARY KEY NOT NULL,
	"job" text NOT NULL,
	"key" text NOT NULL,
	"status" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"stats" jsonb,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "stock_scores" (
	"id" text PRIMARY KEY NOT NULL,
	"company_id" text NOT NULL,
	"run_id" text NOT NULL,
	"bucket_id" text,
	"gate" integer NOT NULL,
	"s" double precision NOT NULL,
	"e" double precision NOT NULL,
	"d" double precision NOT NULL,
	"r" double precision NOT NULL,
	"f" double precision NOT NULL,
	"cluster_ids" jsonb NOT NULL,
	"action" text NOT NULL,
	"engine_version" text NOT NULL,
	"as_of" timestamp with time zone NOT NULL,
	"trace" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "token_marks" (
	"token" text NOT NULL,
	"slot" timestamp with time zone NOT NULL,
	"company_id" text NOT NULL,
	"dex_micro" numeric(78, 0),
	"nav_micro" numeric(78, 0),
	"nav_updated_at" timestamp with time zone,
	"multiplier_wad" numeric(78, 0),
	"gap" double precision,
	"stale" boolean NOT NULL,
	"stale_reason" text,
	"paused" boolean NOT NULL,
	"reference_source" text NOT NULL,
	"block_number" numeric(78, 0),
	"read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "token_marks_token_slot_pk" PRIMARY KEY("token","slot")
);
--> statement-breakpoint
CREATE TABLE "tokens" (
	"address" text PRIMARY KEY NOT NULL,
	"company_id" text NOT NULL,
	"symbol" text NOT NULL,
	"decimals" integer NOT NULL,
	"multiplier_wad" numeric(78, 0) NOT NULL,
	"nav_feed_address" text,
	"paused_features" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"total_supply" double precision,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bucket_allocations" ADD CONSTRAINT "bucket_allocations_bucket_id_buckets_id_fk" FOREIGN KEY ("bucket_id") REFERENCES "public"."buckets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tokens" ADD CONSTRAINT "tokens_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "claim_clusters_company_idx" ON "claim_clusters" USING btree ("company_id","updated_at");--> statement-breakpoint
CREATE INDEX "order_intents_bucket_idx" ON "order_intents" USING btree ("bucket_id","company_id","run_date");--> statement-breakpoint
CREATE INDEX "runs_job_idx" ON "runs" USING btree ("job","started_at");--> statement-breakpoint
CREATE INDEX "stock_scores_bucket_idx" ON "stock_scores" USING btree ("bucket_id","company_id","as_of");--> statement-breakpoint
CREATE INDEX "token_marks_company_idx" ON "token_marks" USING btree ("company_id","slot");--> statement-breakpoint
CREATE INDEX "tokens_company_idx" ON "tokens" USING btree ("company_id");