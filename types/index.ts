export type UserRole = 'admin' | 'employee' | 'manager';

export type EmployeeStatus = 'Active' | 'Inactive';

export type AttendanceStatus =
  | 'On Time'
  | 'Late'
  | 'Late Covered'
  | 'Half-Day'
  | 'Paid Half Day'
  | 'Unpaid Half Day'
  | 'Paid Leave'
  | 'Unpaid Leave'
  | 'Absent';

export type LeaveType =
  | 'Annual Leave'
  | 'Sick Leave'
  | 'Personal Leave'
  | 'Emergency Leave'
  | 'Casual Leave';

export type LeaveStatus =
  | 'Pending'
  | 'Approved - Paid'
  | 'Approved - Unpaid'
  | 'Rejected';

export interface WorkSchedule {
  /** 24-hour format HH:mm, e.g. "09:00" */
  startTime: string;
  /** 24-hour format HH:mm, e.g. "17:00" */
  endTime: string;
}

export interface DesignationItem {
  id: string;
  name: string;
  createdAt: string;
}

export interface Employee {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
  department: string;
  designation: string;
  monthlyBaseSalary: number;
  schedule: WorkSchedule;
  graceMinutes: number;
  status: EmployeeStatus;
  joinDate: string;
  avatarColor: string;
  avatarUrl?: string | null;
  avatarPublicId?: string | null;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  /** YYYY-MM-DD in local calendar */
  date: string;
  /** Snapshot of employee's scheduled startTime (HH:mm) for this day */
  scheduledStart: string;
  /** Snapshot of employee's scheduled endTime (HH:mm) for this day */
  scheduledEnd: string;
  /** Actual check-in time (HH:mm) or null if leave/absent */
  checkInTime: string | null;
  /** Actual check-out time (HH:mm) or null if not yet checked out / leave / absent */
  checkOutTime: string | null;
  status: AttendanceStatus;
  leaveType?: LeaveType | null;
  lateMinutes: number;
  lateOffsetMinutes?: number;
  effectiveLateMinutes?: number;
  overtimeMinutes?: number;
  isNextDayCheckout?: boolean;
  isUnapprovedHalfDay?: boolean;
  hoursWorked: number;
  notes?: string;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: LeaveStatus;
  submittedAt: string;
  reviewedAt?: string;
  reviewerNote?: string;
}

export type HalfDayRequestStatus = LeaveStatus;

export interface HalfDayRequest {
  id: string;
  employeeId: string;
  requestDate: string;
  startTime: string;
  endTime: string;
  reason: string;
  status: HalfDayRequestStatus;
  payType?: 'paid' | 'unpaid' | null;
  adminNote?: string;
  submittedAt: string;
  reviewedAt?: string;
}

export interface NewHalfDayRequestInput {
  requestDate: string;
  startTime: string;
  endTime: string;
  reason: string;
}

export type CompanyOffDayType = 'public_holiday' | 'saturday_off';

export interface CompanyOffDay {
  id: string;
  offDate: string;
  type: CompanyOffDayType;
  title: string;
  createdAt: string;
}

export interface NewCompanyOffDayInput {
  offDate: string;
  type: CompanyOffDayType;
  title?: string;
}

export type CurrentUser =
  | {
      role: 'admin';
      email: string;
      name: string;
    }
  | {
      role: 'employee';
      employeeId: string;
      email: string;
      name: string;
      graceMinutes: number;
    }
  | {
      role: 'manager';
      managerId: string;
      email: string;
      name: string;
    };

export interface AdminCredentialState {
  email: string;
  salt: string;
  passwordHash: string;
  updatedAt?: string;
}

export interface SessionState {
  currentUser: CurrentUser | null;
}

export interface AppPersistedState {
  employees: Employee[];
  attendanceRecords: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  adminCredentials: AdminCredentialState;
  session: SessionState;
}

export type AdminSection =
  | 'overview'
  | 'employees'
  | 'schedules'
  | 'attendance'
  | 'leaves'
  | 'payroll'
  | 'expenses'
  | 'settings';

export type EmployeeSection =
  | 'dashboard'
  | 'history'
  | 'leave'
  | 'half-days';

export type ManagerSection = 'expenses';

export interface ManagerAccount {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  createdAt: string;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  createdAt: string;
  usageCount: number;
}

export interface BudgetRecharge {
  id: string;
  rechargeDate: string;
  amount: number;
  note?: string;
  createdBy: string | null;
  createdByName: string;
  createdAt: string;
}

export interface DailyExpense {
  id: string;
  expenseDate: string;
  categoryId: string;
  categoryName: string;
  amount: number;
  description?: string;
  createdBy: string | null;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseCategoryBreakdown {
  categoryId: string;
  categoryName: string;
  totalAmount: number;
  percentage: number;
  count: number;
}

export interface ExpenseSummaryResponse {
  overall: {
    totalRecharged: number;
    totalSpent: number;
    remainingBudget: number;
  };
  period: {
    month: string;
    totalRecharged: number;
    totalSpent: number;
    netChange: number;
    expenseCount: number;
    rechargeCount: number;
  };
  topCategory: ExpenseCategoryBreakdown | null;
  categoryBreakdown: ExpenseCategoryBreakdown[];
}

export interface LateMilestone {
  threshold: number;
  label: string;
  daysAdded: number;
  reached: boolean;
}

export interface LateDeductionBreakdown {
  lateCount: number;
  deductionDays: number;
  explanation: string;
  milestones: LateMilestone[];
  nextThreshold: number | null;
  latesUntilNextPenalty: number | null;
}

export interface EmployeePayrollSummary {
  employee: Employee;
  month: string;
  monthlyBaseSalary: number;
  dailyRate: number;
  presentDays: number;
  onTimeDays: number;
  lateDays: number;
  lateDates: { date: string; lateMinutes: number; checkInTime: string | null }[];
  lateBreakdown: LateDeductionBreakdown;
  lateDeductionDays: number;
  lateDeductionAmount: number;
  approvedPaidLeaveDays: number;
  paidLeaveDates: string[];
  approvedUnpaidLeaveDays: number;
  unpaidLeaveDates: string[];
  unpaidLeaveDeductionAmount: number;
  absentDays: number;
  totalDeductionDays: number;
  totalDeductionAmount: number;
  finalPayableSalary: number;
}
