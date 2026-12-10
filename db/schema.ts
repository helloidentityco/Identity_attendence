import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

// ---------------------------------------------------------------------------
// PostgreSQL Enums
// ---------------------------------------------------------------------------

export const userRoleEnum = pgEnum('user_role', [
  'admin',
  'employee',
  'manager',
]);

export const attendanceStatusEnum = pgEnum('attendance_status', [
  'on_time',
  'late',
  'covered',
  'absent',
  'paid_leave',
  'unpaid_leave',
  'paid_half_day',
  'unpaid_half_day',
]);

export const attendanceMarkedByEnum = pgEnum('attendance_marked_by', [
  'self',
  'admin',
  'leave_sync',
]);

export const leaveTypeEnum = pgEnum('leave_type', [
  'annual_leave',
  'sick_leave',
  'personal_leave',
  'emergency_leave',
  'casual_leave',
]);

export const companyOffDayTypeEnum = pgEnum('company_off_day_type', [
  'public_holiday',
  'saturday_off',
]);

export const leaveStatusEnum = pgEnum('leave_status', [
  'pending',
  'approved',
  'rejected',
]);

export const leavePayTypeEnum = pgEnum('leave_pay_type', ['paid', 'unpaid']);

export const payrollStatusEnum = pgEnum('payroll_status', [
  'draft',
  'finalized',
  'paid',
]);

export const qrAttendanceActionEnum = pgEnum('qr_attendance_action', [
  'check_in',
  'check_out',
]);

// ---------------------------------------------------------------------------
// 1. Users (Admins & Employees)
// ---------------------------------------------------------------------------

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeCode: varchar('employee_code', { length: 32 }).unique(),
    name: varchar('name', { length: 120 }).notNull(),
    email: varchar('email', { length: 255 }).notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    role: userRoleEnum('role').notNull().default('employee'),
    department: varchar('department', { length: 100 }).default(''),
    designation: varchar('designation', { length: 120 })
      .notNull()
      .default('Staff'),
    monthlyBaseSalary: numeric('monthly_base_salary', {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default('0.00'),
    /** 24-hour HH:mm shift start in Asia/Karachi */
    shiftStart: varchar('shift_start', { length: 5 })
      .notNull()
      .default('09:00'),
    /** 24-hour HH:mm shift end in Asia/Karachi */
    shiftEnd: varchar('shift_end', { length: 5 }).notNull().default('17:00'),
    /** Per-employee check-in grace period in minutes (0 to 180) */
    graceMinutes: integer('grace_minutes').notNull().default(0),
    /** YYYY-MM-DD in Asia/Karachi */
    joinDate: date('join_date', { mode: 'string' }).notNull(),
    avatarUrl: text('avatar_url'),
    avatarPublicId: varchar('avatar_public_id', { length: 255 }),
    avatarColor: varchar('avatar_color', { length: 80 })
      .notNull()
      .default('bg-[#0023BC] text-white'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('users_role_active_idx').on(table.role, table.isActive),
    index('users_department_idx').on(table.department),
    check('users_salary_non_negative', sql`${table.monthlyBaseSalary} >= 0`),
    check(
      'users_shift_start_format',
      sql`${table.shiftStart} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`
    ),
    check(
      'users_shift_end_format',
      sql`${table.shiftEnd} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`
    ),
    check(
      'users_grace_minutes_range',
      sql`${table.graceMinutes} >= 0 AND ${table.graceMinutes} <= 180`
    ),
  ]
);

// ---------------------------------------------------------------------------
// 2. Leave Requests
// ---------------------------------------------------------------------------

export const leaveRequests = pgTable(
  'leave_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    leaveType: leaveTypeEnum('leave_type').notNull(),
    /** Inclusive YYYY-MM-DD in Asia/Karachi */
    startDate: date('start_date', { mode: 'string' }).notNull(),
    /** Inclusive YYYY-MM-DD in Asia/Karachi */
    endDate: date('end_date', { mode: 'string' }).notNull(),
    totalDays: integer('total_days').notNull(),
    reason: text('reason').notNull(),
    status: leaveStatusEnum('status').notNull().default('pending'),
    /** Required when status === 'approved'; null while pending or rejected */
    payType: leavePayTypeEnum('pay_type'),
    adminRemarks: text('admin_remarks'),
    reviewedBy: uuid('reviewed_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('leave_employee_range_type_uniq').on(
      table.employeeId,
      table.startDate,
      table.endDate,
      table.leaveType
    ),
    index('leave_employee_status_idx').on(table.employeeId, table.status),
    index('leave_status_dates_idx').on(
      table.status,
      table.startDate,
      table.endDate
    ),
    check('leave_dates_valid', sql`${table.endDate} >= ${table.startDate}`),
    check('leave_total_days_positive', sql`${table.totalDays} > 0`),
    check(
      'leave_approved_requires_pay_type',
      sql`(${table.status} <> 'approved' OR ${table.payType} IS NOT NULL)`
    ),
  ]
);

// ---------------------------------------------------------------------------
// 3. Attendance Logs (Asia/Karachi daily boundary, no overtime fields)
// ---------------------------------------------------------------------------

export const attendanceLogs = pgTable(
  'attendance_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Calendar date YYYY-MM-DD evaluated in Asia/Karachi */
    attendanceDate: date('attendance_date', { mode: 'string' }).notNull(),
    /** Snapshot of employee shift start (HH:mm) on this date */
    scheduledStart: varchar('scheduled_start', { length: 5 }).notNull(),
    /** Snapshot of employee shift end (HH:mm) on this date */
    scheduledEnd: varchar('scheduled_end', { length: 5 }).notNull(),
    checkInAt: timestamp('check_in_at', { withTimezone: true }),
    checkOutAt: timestamp('check_out_at', { withTimezone: true }),
    status: attendanceStatusEnum('status').notNull(),
    lateMinutes: integer('late_minutes').notNull().default(0),
    lateOffsetMinutes: integer('late_offset_minutes').notNull().default(0),
    overtimeMinutes: integer('overtime_minutes').notNull().default(0),
    markedBy: attendanceMarkedByEnum('marked_by').notNull().default('self'),
    markedByUserId: uuid('marked_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    leaveRequestId: uuid('leave_request_id').references(
      () => leaveRequests.id,
      { onDelete: 'set null' }
    ),
    leaveType: leaveTypeEnum('leave_type'),
    isUnapprovedHalfDay: boolean('is_unapproved_half_day')
      .notNull()
      .default(false),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('attendance_employee_date_uniq').on(
      table.employeeId,
      table.attendanceDate
    ),
    index('attendance_date_idx').on(table.attendanceDate),
    index('attendance_employee_status_date_idx').on(
      table.employeeId,
      table.status,
      table.attendanceDate
    ),
    check('attendance_late_minutes_non_negative', sql`${table.lateMinutes} >= 0`),
    check(
      'attendance_late_offset_non_negative',
      sql`${table.lateOffsetMinutes} >= 0`
    ),
    check(
      'attendance_overtime_non_negative',
      sql`${table.overtimeMinutes} >= 0`
    ),
    check(
      'attendance_checkout_after_checkin',
      sql`${table.checkOutAt} IS NULL OR (${table.checkInAt} IS NOT NULL AND ${table.checkOutAt} >= ${table.checkInAt})`
    ),
    check(
      'attendance_scheduled_start_format',
      sql`${table.scheduledStart} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`
    ),
    check(
      'attendance_scheduled_end_format',
      sql`${table.scheduledEnd} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`
    ),
  ]
);

// ---------------------------------------------------------------------------
// 4. Payroll Records (Admin-only monthly snapshots, no overtime fields)
// ---------------------------------------------------------------------------

export const payrollRecords = pgTable(
  'payroll_records',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Payroll cycle in YYYY-MM (Asia/Karachi) */
    payrollMonth: varchar('payroll_month', { length: 7 }).notNull(),
    monthlyBaseSalary: numeric('monthly_base_salary', {
      precision: 12,
      scale: 2,
    }).notNull(),
    /** monthlyBaseSalary / 30 */
    dailyRate: numeric('daily_rate', { precision: 12, scale: 2 }).notNull(),
    presentDays: integer('present_days').notNull().default(0),
    onTimeDays: integer('on_time_days').notNull().default(0),
    lateDays: integer('late_days').notNull().default(0),
    lateDeductionDays: numeric('late_deduction_days', {
      precision: 5,
      scale: 2,
    })
      .notNull()
      .default('0.00'),
    lateDeductionAmount: numeric('late_deduction_amount', {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default('0.00'),
    approvedPaidLeaveDays: integer('approved_paid_leave_days')
      .notNull()
      .default(0),
    approvedUnpaidLeaveDays: integer('approved_unpaid_leave_days')
      .notNull()
      .default(0),
    unpaidLeaveDeductionAmount: numeric('unpaid_leave_deduction_amount', {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default('0.00'),
    absentDays: integer('absent_days').notNull().default(0),
    totalDeductionDays: numeric('total_deduction_days', {
      precision: 5,
      scale: 2,
    })
      .notNull()
      .default('0.00'),
    totalDeductionAmount: numeric('total_deduction_amount', {
      precision: 12,
      scale: 2,
    })
      .notNull()
      .default('0.00'),
    finalPayableSalary: numeric('final_payable_salary', {
      precision: 12,
      scale: 2,
    }).notNull(),
    status: payrollStatusEnum('status').notNull().default('draft'),
    generatedBy: uuid('generated_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    finalizedAt: timestamp('finalized_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex('payroll_employee_month_uniq').on(
      table.employeeId,
      table.payrollMonth
    ),
    index('payroll_month_status_idx').on(table.payrollMonth, table.status),
    check(
      'payroll_month_format',
      sql`${table.payrollMonth} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`
    ),
    check(
      'payroll_amounts_non_negative',
      sql`${table.monthlyBaseSalary} >= 0 AND ${table.dailyRate} >= 0 AND ${table.lateDeductionDays} >= 0 AND ${table.lateDeductionAmount} >= 0 AND ${table.unpaidLeaveDeductionAmount} >= 0 AND ${table.totalDeductionDays} >= 0 AND ${table.totalDeductionAmount} >= 0 AND ${table.finalPayableSalary} >= 0`
    ),
    check(
      'payroll_counts_non_negative',
      sql`${table.presentDays} >= 0 AND ${table.onTimeDays} >= 0 AND ${table.lateDays} >= 0 AND ${table.approvedPaidLeaveDays} >= 0 AND ${table.approvedUnpaidLeaveDays} >= 0 AND ${table.absentDays} >= 0`
    ),
  ]
);

// ---------------------------------------------------------------------------
// 5. QR Attendance Tokens (5-minute rotating, single-use, geofence-audited)
// ---------------------------------------------------------------------------

export const qrAttendanceTokens = pgTable(
  'qr_attendance_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    /** SHA-256 hex digest of the raw URL token; raw token is never stored in DB */
    tokenHash: text('token_hash').notNull().unique(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    actionType: qrAttendanceActionEnum('action_type').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    verifiedLat: doublePrecision('verified_lat'),
    verifiedLng: doublePrecision('verified_lng'),
    accuracyMeters: doublePrecision('accuracy_meters'),
    distanceMeters: doublePrecision('distance_meters'),
    verificationResult: text('verification_result'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('qr_tokens_employee_expires_idx').on(
      table.employeeId,
      table.expiresAt
    ),
    index('qr_tokens_expires_idx').on(table.expiresAt),
  ]
);

// ---------------------------------------------------------------------------
// 6. Designations (Admin-managed roles / job titles)
// ---------------------------------------------------------------------------

export const designations = pgTable('designations', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

// ---------------------------------------------------------------------------
// 7. Half-Day Requests (Employee self-service + Admin Paid/Unpaid approval)
// ---------------------------------------------------------------------------

export const halfDayRequests = pgTable(
  'half_day_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Calendar date YYYY-MM-DD in Asia/Karachi */
    requestDate: date('request_date', { mode: 'string' }).notNull(),
    /** 24-hour HH:mm */
    startTime: varchar('start_time', { length: 5 }).notNull(),
    /** 24-hour HH:mm */
    endTime: varchar('end_time', { length: 5 }).notNull(),
    reason: text('reason').notNull(),
    status: leaveStatusEnum('status').notNull().default('pending'),
    /** Set when approved ('paid' | 'unpaid'); null while pending or rejected */
    payType: leavePayTypeEnum('pay_type'),
    adminNote: text('admin_note'),
    reviewedBy: uuid('reviewed_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('half_day_employee_date_idx').on(table.employeeId, table.requestDate),
    index('half_day_status_idx').on(table.status),
    check(
      'half_day_start_time_format',
      sql`${table.startTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`
    ),
    check(
      'half_day_end_time_format',
      sql`${table.endTime} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`
    ),
    check('half_day_times_differ', sql`${table.startTime} <> ${table.endTime}`),
    check(
      'half_day_approved_requires_pay_type',
      sql`(${table.status} <> 'approved' OR ${table.payType} IS NOT NULL)`
    ),
  ]
);

// ---------------------------------------------------------------------------
// 8. Auto-Absent Daily Execution Log (Once-per-date guard)
// ---------------------------------------------------------------------------

export const autoAbsentRuns = pgTable('auto_absent_runs', {
  /** Calendar date YYYY-MM-DD in Asia/Karachi */
  runDate: date('run_date', { mode: 'string' }).primaryKey(),
  markedCount: integer('marked_count').notNull().default(0),
  skippedCount: integer('skipped_count').notNull().default(0),
  /** 'cron' | 'catchup' | 'manual_admin' */
  triggerSource: text('trigger_source').notNull().default('cron'),
  processedAt: timestamp('processed_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

// ---------------------------------------------------------------------------
// 9. Company Off-Days (Public Holidays & Admin Saturday Off-Days)
// ---------------------------------------------------------------------------

export const companyOffDays = pgTable(
  'company_off_days',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    /** Calendar date YYYY-MM-DD in Asia/Karachi */
    offDate: date('off_date', { mode: 'string' }).notNull().unique(),
    type: companyOffDayTypeEnum('type').notNull(),
    title: text('title').notNull(),
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('company_off_days_type_date_idx').on(table.type, table.offDate),
  ]
);

// ---------------------------------------------------------------------------
// 10. Expense Management (Categories, Budget Recharges, Daily Expenses)
// ---------------------------------------------------------------------------

export const expenseCategories = pgTable('expense_categories', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull().unique(),
  createdBy: uuid('created_by').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const budgetRecharges = pgTable(
  'budget_recharges',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    /** Calendar date YYYY-MM-DD in Asia/Karachi */
    rechargeDate: date('recharge_date', { mode: 'string' }).notNull(),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    note: text('note'),
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('budget_recharges_date_idx').on(table.rechargeDate),
    check('budget_recharge_amount_positive', sql`${table.amount} > 0`),
  ]
);

export const dailyExpenses = pgTable(
  'daily_expenses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    /** Calendar date YYYY-MM-DD in Asia/Karachi */
    expenseDate: date('expense_date', { mode: 'string' }).notNull(),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => expenseCategories.id, { onDelete: 'restrict' }),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    description: text('description'),
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('daily_expenses_date_idx').on(table.expenseDate),
    index('daily_expenses_category_date_idx').on(
      table.categoryId,
      table.expenseDate
    ),
    check('daily_expense_amount_positive', sql`${table.amount} > 0`),
  ]
);

// ---------------------------------------------------------------------------
// Drizzle Relations
// ---------------------------------------------------------------------------

export const usersRelations = relations(users, ({ many }) => ({
  attendanceLogs: many(attendanceLogs, {
    relationName: 'employeeAttendance',
  }),
  markedAttendanceLogs: many(attendanceLogs, {
    relationName: 'markedAttendance',
  }),
  leaveRequests: many(leaveRequests, {
    relationName: 'employeeLeaves',
  }),
  reviewedLeaveRequests: many(leaveRequests, {
    relationName: 'reviewedLeaves',
  }),
  halfDayRequests: many(halfDayRequests, {
    relationName: 'employeeHalfDays',
  }),
  reviewedHalfDayRequests: many(halfDayRequests, {
    relationName: 'reviewedHalfDays',
  }),
  payrollRecords: many(payrollRecords, {
    relationName: 'employeePayrolls',
  }),
  generatedPayrollRecords: many(payrollRecords, {
    relationName: 'generatedPayrolls',
  }),
  qrAttendanceTokens: many(qrAttendanceTokens),
}));

export const leaveRequestsRelations = relations(
  leaveRequests,
  ({ one, many }) => ({
    employee: one(users, {
      fields: [leaveRequests.employeeId],
      references: [users.id],
      relationName: 'employeeLeaves',
    }),
    reviewer: one(users, {
      fields: [leaveRequests.reviewedBy],
      references: [users.id],
      relationName: 'reviewedLeaves',
    }),
    attendanceLogs: many(attendanceLogs),
  })
);

export const attendanceLogsRelations = relations(attendanceLogs, ({ one }) => ({
  employee: one(users, {
    fields: [attendanceLogs.employeeId],
    references: [users.id],
    relationName: 'employeeAttendance',
  }),
  markedByUser: one(users, {
    fields: [attendanceLogs.markedByUserId],
    references: [users.id],
    relationName: 'markedAttendance',
  }),
  leaveRequest: one(leaveRequests, {
    fields: [attendanceLogs.leaveRequestId],
    references: [leaveRequests.id],
  }),
}));

export const payrollRecordsRelations = relations(payrollRecords, ({ one }) => ({
  employee: one(users, {
    fields: [payrollRecords.employeeId],
    references: [users.id],
    relationName: 'employeePayrolls',
  }),
  generator: one(users, {
    fields: [payrollRecords.generatedBy],
    references: [users.id],
    relationName: 'generatedPayrolls',
  }),
}));

export const qrAttendanceTokensRelations = relations(
  qrAttendanceTokens,
  ({ one }) => ({
    employee: one(users, {
      fields: [qrAttendanceTokens.employeeId],
      references: [users.id],
    }),
  })
);

export const halfDayRequestsRelations = relations(
  halfDayRequests,
  ({ one }) => ({
    employee: one(users, {
      fields: [halfDayRequests.employeeId],
      references: [users.id],
      relationName: 'employeeHalfDays',
    }),
    reviewer: one(users, {
      fields: [halfDayRequests.reviewedBy],
      references: [users.id],
      relationName: 'reviewedHalfDays',
    }),
  })
);

// ---------------------------------------------------------------------------
// Inferred Model Types
// ---------------------------------------------------------------------------

export type UserRecord = typeof users.$inferSelect;
export type NewUserRecord = typeof users.$inferInsert;

export type LeaveRequestRecord = typeof leaveRequests.$inferSelect;
export type NewLeaveRequestRecord = typeof leaveRequests.$inferInsert;

export type HalfDayRequestRecord = typeof halfDayRequests.$inferSelect;
export type NewHalfDayRequestRecord = typeof halfDayRequests.$inferInsert;

export type AutoAbsentRunRecord = typeof autoAbsentRuns.$inferSelect;
export type NewAutoAbsentRunRecord = typeof autoAbsentRuns.$inferInsert;

export type CompanyOffDayRecord = typeof companyOffDays.$inferSelect;
export type NewCompanyOffDayRecord = typeof companyOffDays.$inferInsert;
export type CompanyOffDayType =
  (typeof companyOffDayTypeEnum.enumValues)[number];

export const expenseCategoriesRelations = relations(
  expenseCategories,
  ({ one, many }) => ({
    creator: one(users, {
      fields: [expenseCategories.createdBy],
      references: [users.id],
    }),
    expenses: many(dailyExpenses),
  })
);

export const budgetRechargesRelations = relations(
  budgetRecharges,
  ({ one }) => ({
    creator: one(users, {
      fields: [budgetRecharges.createdBy],
      references: [users.id],
    }),
  })
);

export const dailyExpensesRelations = relations(dailyExpenses, ({ one }) => ({
  category: one(expenseCategories, {
    fields: [dailyExpenses.categoryId],
    references: [expenseCategories.id],
  }),
  creator: one(users, {
    fields: [dailyExpenses.createdBy],
    references: [users.id],
  }),
}));

export type ExpenseCategoryRecord = typeof expenseCategories.$inferSelect;
export type NewExpenseCategoryRecord = typeof expenseCategories.$inferInsert;

export type BudgetRechargeRecord = typeof budgetRecharges.$inferSelect;
export type NewBudgetRechargeRecord = typeof budgetRecharges.$inferInsert;

export type DailyExpenseRecord = typeof dailyExpenses.$inferSelect;
export type NewDailyExpenseRecord = typeof dailyExpenses.$inferInsert;

export type AttendanceLogRecord = typeof attendanceLogs.$inferSelect;
export type NewAttendanceLogRecord = typeof attendanceLogs.$inferInsert;

export type PayrollRecord = typeof payrollRecords.$inferSelect;
export type NewPayrollRecord = typeof payrollRecords.$inferInsert;

export type QrAttendanceToken = typeof qrAttendanceTokens.$inferSelect;
export type NewQrAttendanceToken = typeof qrAttendanceTokens.$inferInsert;
export type QrAttendanceAction =
  (typeof qrAttendanceActionEnum.enumValues)[number];

export type DesignationRecord = typeof designations.$inferSelect;
export type NewDesignationRecord = typeof designations.$inferInsert;
