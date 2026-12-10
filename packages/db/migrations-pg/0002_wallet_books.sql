CREATE TABLE "wallet_books" (
	"user_id" text PRIMARY KEY NOT NULL,
	"payload" text NOT NULL,
	"watched_symbols" text DEFAULT '[]' NOT NULL,
	"updated_at" text NOT NULL
);
