CREATE TABLE "limit_counters" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "limit_counters_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
ALTER TABLE "cli_logins" ADD COLUMN "reissue_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "limit_counters_window_start_idx" ON "limit_counters" USING btree ("window_start");