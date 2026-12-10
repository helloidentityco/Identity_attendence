CREATE TABLE "half_day_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"request_date" date NOT NULL,
	"start_time" varchar(5) NOT NULL,
	"end_time" varchar(5) NOT NULL,
	"reason" text NOT NULL,
	"status" "leave_status" DEFAULT 'pending' NOT NULL,
	"pay_type" "leave_pay_type",
	"admin_note" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "half_day_start_time_format" CHECK ("half_day_requests"."start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "half_day_end_time_format" CHECK ("half_day_requests"."end_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "half_day_times_differ" CHECK ("half_day_requests"."start_time" <> "half_day_requests"."end_time"),
	CONSTRAINT "half_day_approved_requires_pay_type" CHECK (("half_day_requests"."status" <> 'approved' OR "half_day_requests"."pay_type" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "half_day_requests" ADD CONSTRAINT "half_day_requests_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "half_day_requests" ADD CONSTRAINT "half_day_requests_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "half_day_employee_date_idx" ON "half_day_requests" USING btree ("employee_id","request_date");--> statement-breakpoint
CREATE INDEX "half_day_status_idx" ON "half_day_requests" USING btree ("status");