CREATE TYPE "public"."company_off_day_type" AS ENUM('public_holiday', 'saturday_off');--> statement-breakpoint
ALTER TYPE "public"."leave_type" ADD VALUE 'casual_leave';--> statement-breakpoint
CREATE TABLE "company_off_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"off_date" date NOT NULL,
	"type" "company_off_day_type" NOT NULL,
	"title" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_off_days_off_date_unique" UNIQUE("off_date")
);
--> statement-breakpoint
ALTER TABLE "company_off_days" ADD CONSTRAINT "company_off_days_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_off_days_type_date_idx" ON "company_off_days" USING btree ("type","off_date");