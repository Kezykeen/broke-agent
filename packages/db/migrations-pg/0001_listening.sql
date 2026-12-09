CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TABLE "cluster_items" (
	"item_id" text NOT NULL,
	"company_id" text NOT NULL,
	"status" text NOT NULL,
	"cluster_id" text,
	"claim" text,
	"claim_type" text,
	"direction" integer,
	"confidence" double precision,
	"quote" text,
	"content_quality" double precision,
	"injection_flag" boolean DEFAULT false NOT NULL,
	"embedding" vector(512),
	"note" text,
	"analysed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "cluster_items_item_id_company_id_pk" PRIMARY KEY("item_id","company_id")
);
--> statement-breakpoint
CREATE TABLE "cluster_state" (
	"cluster_id" text PRIMARY KEY NOT NULL,
	"company_id" text NOT NULL,
	"claim_type" text NOT NULL,
	"direction" integer NOT NULL,
	"centroid" vector(512) NOT NULL,
	"n" integer NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"last_item_at" timestamp with time zone NOT NULL,
	"contradicted_at" timestamp with time zone,
	"closed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "collector_cursors" (
	"collector" text PRIMARY KEY NOT NULL,
	"cursor" text,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "llm_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"task" text NOT NULL,
	"output" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "llm_calls" (
	"id" serial PRIMARY KEY NOT NULL,
	"run_id" text NOT NULL,
	"task" text NOT NULL,
	"caller" text NOT NULL,
	"vendor" text,
	"model" text,
	"attempts" integer NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cost_micro_usd" numeric(78, 0),
	"cost_source" text NOT NULL,
	"cache_hit" boolean NOT NULL,
	"duration_ms" integer NOT NULL,
	"error_kind" text,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "raw_items" (
	"id" text PRIMARY KEY NOT NULL,
	"collector" text NOT NULL,
	"source_id" text NOT NULL,
	"external_id" text NOT NULL,
	"url" text NOT NULL,
	"canonical_url" text NOT NULL,
	"publisher" text NOT NULL,
	"title" text NOT NULL,
	"text" text NOT NULL,
	"content_hash" text NOT NULL,
	"minhash" jsonb,
	"origin_group_id" text NOT NULL,
	"company_ids" jsonb NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "raw_items_canonical_url_unique" UNIQUE("canonical_url"),
	CONSTRAINT "raw_items_content_hash_unique" UNIQUE("content_hash")
);
--> statement-breakpoint
CREATE TABLE "sources" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"tier" integer NOT NULL,
	"reputation" double precision NOT NULL,
	"seeded" boolean DEFAULT false NOT NULL,
	"first_seen_at" timestamp with time zone NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	"misses" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cluster_items" ADD CONSTRAINT "cluster_items_item_id_raw_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."raw_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cluster_items_cluster_idx" ON "cluster_items" USING btree ("cluster_id");--> statement-breakpoint
CREATE INDEX "cluster_items_embedding_idx" ON "cluster_items" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "cluster_state_company_idx" ON "cluster_state" USING btree ("company_id","last_item_at");--> statement-breakpoint
CREATE INDEX "llm_calls_at_idx" ON "llm_calls" USING btree ("at");--> statement-breakpoint
CREATE INDEX "raw_items_published_idx" ON "raw_items" USING btree ("published_at");--> statement-breakpoint
CREATE INDEX "raw_items_origin_idx" ON "raw_items" USING btree ("origin_group_id");