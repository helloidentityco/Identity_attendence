CREATE TABLE "auto_absent_runs" (
	"run_date" date PRIMARY KEY NOT NULL,
	"marked_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	"trigger_source" text DEFAULT 'cron' NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL
);
