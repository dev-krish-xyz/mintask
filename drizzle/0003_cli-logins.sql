CREATE TABLE "cli_login_code_misses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cli_logins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"device_secret_hash" text NOT NULL,
	"login_code_hash" text NOT NULL,
	"machine_name" text NOT NULL,
	"replaces_key_hash" text,
	"ip_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"user_id" text,
	"api_key_id" uuid,
	"poll_interval" integer DEFAULT 5 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_polled_at" timestamp with time zone,
	CONSTRAINT "cli_logins_device_secret_hash" UNIQUE("device_secret_hash"),
	CONSTRAINT "cli_logins_login_code_hash" UNIQUE("login_code_hash"),
	CONSTRAINT "cli_logins_status" CHECK ("cli_logins"."status" in ('pending', 'approved', 'denied', 'issued'))
);
--> statement-breakpoint
CREATE INDEX "cli_login_code_misses_user_created_at_idx" ON "cli_login_code_misses" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "cli_logins_ip_hash_created_at_idx" ON "cli_logins" USING btree ("ip_hash","created_at");--> statement-breakpoint
CREATE INDEX "cli_logins_expires_at_idx" ON "cli_logins" USING btree ("expires_at");