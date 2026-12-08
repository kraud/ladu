CREATE TABLE "ekilex_cache" (
	"key" text PRIMARY KEY NOT NULL,
	"answer" jsonb NOT NULL,
	"fetched_at" timestamp DEFAULT now() NOT NULL
);
