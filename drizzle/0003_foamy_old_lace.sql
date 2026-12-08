ALTER TABLE "attendance_logs" ADD COLUMN "late_offset_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_logs" ADD COLUMN "overtime_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_late_offset_non_negative" CHECK ("attendance_logs"."late_offset_minutes" >= 0);--> statement-breakpoint
ALTER TABLE "attendance_logs" ADD CONSTRAINT "attendance_overtime_non_negative" CHECK ("attendance_logs"."overtime_minutes" >= 0);