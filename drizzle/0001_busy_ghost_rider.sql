CREATE TYPE "public"."qr_attendance_action" AS ENUM('check_in', 'check_out');--> statement-breakpoint
CREATE TABLE "qr_attendance_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"employee_id" uuid NOT NULL,
	"action_type" "qr_attendance_action" NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"verified_lat" double precision,
	"verified_lng" double precision,
	"accuracy_meters" double precision,
	"distance_meters" double precision,
	"verification_result" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qr_attendance_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "qr_attendance_tokens" ADD CONSTRAINT "qr_attendance_tokens_employee_id_users_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "qr_tokens_employee_expires_idx" ON "qr_attendance_tokens" USING btree ("employee_id","expires_at");--> statement-breakpoint
CREATE INDEX "qr_tokens_expires_idx" ON "qr_attendance_tokens" USING btree ("expires_at");