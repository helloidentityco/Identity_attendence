CREATE TYPE "public"."attendance_marked_by" AS ENUM('self', 'admin', 'leave_sync');--> statement-breakpoint
CREATE TYPE "public"."attendance_status" AS ENUM('on_time', 'late', 'absent', 'paid_leave', 'unpaid_leave');--> statement-breakpoint
CREATE TYPE "public"."leave_pay_type" AS ENUM('paid', 'unpaid');--> statement-breakpoint
CREATE TYPE "public"."leave_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."leave_type" AS ENUM('annual_leave', 'sick_leave', 'personal_leave', 'emergency_leave');--> statement-breakpoint
CREATE TYPE "public"."payroll_status" AS ENUM('draft', 'finalized', 'paid');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('admin', 'employee');--> statement-breakpoint
CREATE TABLE "attendance_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"attendance_date" date NOT NULL,
	"scheduled_start" varchar(5) NOT NULL,
	"scheduled_end" varchar(5) NOT NULL,
	"check_in_at" timestamp with time zone,
	"check_out_at" timestamp with time zone,
	"status" "attendance_status" NOT NULL,
	"late_minutes" integer DEFAULT 0 NOT NULL,
	"marked_by" "attendance_marked_by" DEFAULT 'self' NOT NULL,
	"marked_by_user_id" uuid,
	"leave_request_id" uuid,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_late_minutes_non_negative" CHECK ("attendance_logs"."late_minutes" >= 0),
	CONSTRAINT "attendance_checkout_after_checkin" CHECK ("attendance_logs"."check_out_at" IS NULL OR ("attendance_logs"."check_in_at" IS NOT NULL AND "attendance_logs"."check_out_at" >= "attendance_logs"."check_in_at")),
	CONSTRAINT "attendance_scheduled_start_format" CHECK ("attendance_logs"."scheduled_start" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "attendance_scheduled_end_format" CHECK ("attendance_logs"."scheduled_end" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
CREATE TABLE "leave_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"leave_type" "leave_type" NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"total_days" integer NOT NULL,
	"reason" text NOT NULL,
	"status" "leave_status" DEFAULT 'pending' NOT NULL,
	"pay_type" "leave_pay_type",
	"admin_remarks" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leave_dates_valid" CHECK ("leave_requests"."end_date" >= "leave_requests"."start_date"),
	CONSTRAINT "leave_total_days_positive" CHECK ("leave_requests"."total_days" > 0),
	CONSTRAINT "leave_approved_requires_pay_type" CHECK (("leave_requests"."status" <> 'approved' OR "leave_requests"."pay_type" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "payroll_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_id" uuid NOT NULL,
	"payroll_month" varchar(7) NOT NULL,
	"monthly_base_salary" numeric(12, 2) NOT NULL,
	"daily_rate" numeric(12, 2) NOT NULL,
	"present_days" integer DEFAULT 0 NOT NULL,
	"on_time_days" integer DEFAULT 0 NOT NULL,
	"late_days" integer DEFAULT 0 NOT NULL,
	"late_deduction_days" numeric(5, 2) DEFAULT '0.00' NOT NULL,
	"late_deduction_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"approved_paid_leave_days" integer DEFAULT 0 NOT NULL,
	"approved_unpaid_leave_days" integer DEFAULT 0 NOT NULL,
	"unpaid_leave_deduction_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"absent_days" integer DEFAULT 0 NOT NULL,
	"total_deduction_days" numeric(5, 2) DEFAULT '0.00' NOT NULL,
	"total_deduction_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"final_payable_salary" numeric(12, 2) NOT NULL,
	"status" "payroll_status" DEFAULT 'draft' NOT NULL,
	"generated_by" uuid,
	"finalized_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payroll_month_format" CHECK ("payroll_records"."payroll_month" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
	CONSTRAINT "payroll_amounts_non_negative" CHECK ("payroll_records"."monthly_base_salary" >= 0 AND "payroll_records"."daily_rate" >= 0 AND "payroll_records"."late_deduction_days" >= 0 AND "payroll_records"."late_deduction_amount" >= 0 AND "payroll_records"."unpaid_leave_deduction_amount" >= 0 AND "payroll_records"."total_deduction_days" >= 0 AND "payroll_records"."total_deduction_amount" >= 0 AND "payroll_records"."final_payable_salary" >= 0),
	CONSTRAINT "payroll_counts_non_negative" CHECK ("payroll_records"."present_days" >= 0 AND "payroll_records"."on_time_days" >= 0 AND "payroll_records"."late_days" >= 0 AND "payroll_records"."approved_paid_leave_days" >= 0 AND "payroll_records"."approved_unpaid_leave_days" >= 0 AND "payroll_records"."absent_days" >= 0)
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"employee_code" varchar(32),
	"name" varchar(120) NOT NULL,
	"email" varchar(255) NOT NULL,
	"password_hash" text NOT NULL,
	"role" "user_role" DEFAULT 'employee' NOT NULL,
	"department" varchar(100) DEFAULT 'General' NOT NULL,
	"designation" varchar(120) DEFAULT 'Staff' NOT NULL,
	"monthly_base_salary" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"shift_start" varchar(5) DEFAULT '09:00' NOT NULL,
	"shift_end" varchar(5) DEFAULT '17:00' NOT NULL,
	"join_date" date NOT NULL,
	"avatar_url" text,
	"avatar_public_id" varchar(255),
	"avatar_color" varchar(80) DEFAULT 'bg-[#0023BC] text-white' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_employee_code_unique" UNIQUE("employee_code"),
	CONSTRAINT "users_email_unique" UNIQUE("email"),
	CONSTRAINT "users_salary_non_negative" CHECK ("users"."monthly_base_salary" >= 0),
	CONSTRAINT "users_shift_start_format" CHECK ("users"."shift_start" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "users_shift_end_format" CHECK ("users"."shift_end" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
);
--> statement-breakpoint
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_marked_by_user_id_users_id_fk" FOREIGN KEY ("marked_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_logs_leave_request_id_leave_requests_id_fk" FOREIGN KEY ("leave_request_id") REFERENCES "public"."leave_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_generated_by_users_id_fk" FOREIGN KEY ("generated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_employee_date_uniq" ON "attendance_logs" USING btree ("employee_id","attendance_date");--> statement-breakpoint
CREATE INDEX "attendance_date_idx" ON "attendance_logs" USING btree ("attendance_date");--> statement-breakpoint
CREATE INDEX "attendance_employee_status_date_idx" ON "attendance_logs" USING btree ("employee_id","status","attendance_date");--> statement-breakpoint
CREATE UNIQUE INDEX "leave_employee_range_type_uniq" ON "leave_requests" USING btree ("employee_id","start_date","end_date","leave_type");--> statement-breakpoint
CREATE INDEX "leave_employee_status_idx" ON "leave_requests" USING btree ("employee_id","status");--> statement-breakpoint
CREATE INDEX "leave_status_dates_idx" ON "leave_requests" USING btree ("status","start_date","end_date");--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_employee_month_uniq" ON "payroll_records" USING btree ("employee_id","payroll_month");--> statement-breakpoint
CREATE INDEX "payroll_month_status_idx" ON "payroll_records" USING btree ("payroll_month","status");--> statement-breakpoint
CREATE INDEX "users_role_active_idx" ON "users" USING btree ("role","is_active");--> statement-breakpoint
CREATE INDEX "users_department_idx" ON "users" USING btree ("department");