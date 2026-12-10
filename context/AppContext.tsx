'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  AttendanceRecord,
  AttendanceStatus,
  CompanyOffDay,
  CurrentUser,
  DesignationItem,
  Employee,
  HalfDayRequest,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
  NewCompanyOffDayInput,
  NewHalfDayRequestInput,
  UserRole,
  WorkSchedule,
} from '@/types';
import {
  buildAdjustmentKey,
  buildPayslipId,
  computeEmployeePayrollSlip,
  computeMonthlyPayrollRun,
  ComputedPayrollSlip,
  DEFAULT_PAYROLL_SETTINGS,
  EmployeeMonthlyAdjustments,
  EMPTY_ADJUSTMENTS,
  MonthlyPayrollRunSummary,
  parsePayslipId,
  PayrollSettings,
  PayrollSlipStatus,
} from '@/lib/payrollEngine';
import type { SerializedPayrollRecord } from '@/lib/dbMappers';

export interface NewEmployeeInput {
  name: string;
  email: string;
  password?: string;
  department?: string;
  designation: string;
  monthlyBaseSalary: number;
  schedule: WorkSchedule;
  graceMinutes?: number;
  status: Employee['status'];
  joinDate: string;
  avatarUrl?: string | null;
  avatarPublicId?: string | null;
}

export interface NewLeaveRequestInput {
  employeeId: string;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
}

export interface ManualAttendanceInput {
  employeeId: string;
  date: string;
  status:
    | 'On Time'
    | 'Late'
    | 'Absent'
    | 'Paid Leave'
    | 'Unpaid Leave'
    | 'Paid Half Day'
    | 'Unpaid Half Day';
  leaveType?: LeaveType;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  notes?: string;
}

export interface EditAttendancePatch {
  status?: AttendanceStatus;
  leaveType?: LeaveType | null;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  notes?: string | null;
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
}

export interface AttendanceActionResult extends AuthActionResult {
  record?: AttendanceRecord;
}

export interface LeaveActionResult extends AuthActionResult {
  leaveRequest?: LeaveRequest;
}

export interface HalfDayActionResult extends AuthActionResult {
  halfDayRequest?: HalfDayRequest;
}

export interface ReviewHalfDayInput {
  decision: 'approve' | 'reject';
  payType?: 'paid' | 'unpaid';
  adminNote?: string;
}

export interface AvatarUploadResult extends AuthActionResult {
  avatarUrl?: string;
  avatarPublicId?: string;
}

export interface DesignationActionResult extends AuthActionResult {
  designation?: DesignationItem;
}

export interface CompanyOffDayActionResult extends AuthActionResult {
  offDay?: CompanyOffDay;
}

interface SlipStatusMap {
  [slipId: string]: { status: PayrollSlipStatus; paidAt?: string };
}

interface AppContextValue {
  isHydrated: boolean;
  isLoadingData: boolean;
  apiError: string | null;
  activeStaffCount: number;
  employees: Employee[];
  designations: DesignationItem[];
  attendanceRecords: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  halfDayRequests: HalfDayRequest[];
  companyOffDays: CompanyOffDay[];
  currentUser: CurrentUser | null;
  role: UserRole | null;
  activeEmployeeId: string;
  activeEmployee: Employee | undefined;
  adminEmail: string;
  adminCredentialUpdatedAt?: string;
  refreshAll: () => Promise<void>;
  refreshAttendance: () => Promise<void>;
  refreshDesignations: () => Promise<void>;
  refreshHalfDayRequests: () => Promise<void>;
  refreshCompanyOffDays: () => Promise<void>;
  addDesignation: (name: string) => Promise<DesignationActionResult>;
  deleteDesignation: (id: string) => Promise<AuthActionResult>;
  addCompanyOffDay: (
    input: NewCompanyOffDayInput
  ) => Promise<CompanyOffDayActionResult>;
  deleteCompanyOffDay: (id: string) => Promise<AuthActionResult>;
  loginAsAdmin: (email: string, password: string) => Promise<AuthActionResult>;
  loginAsEmployee: (
    email: string,
    password: string
  ) => Promise<AuthActionResult>;
  loginManager: (email: string, password: string) => Promise<AuthActionResult>;
  updateAdminPassword: (
    currentPassword: string,
    newPassword: string,
    nextEmail?: string
  ) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  addEmployee: (input: NewEmployeeInput) => Promise<AuthActionResult>;
  updateEmployee: (
    id: string,
    patch: Partial<NewEmployeeInput>
  ) => Promise<AuthActionResult>;
  deleteEmployee: (id: string) => Promise<AuthActionResult>;
  uploadEmployeeAvatar: (file: File) => Promise<AvatarUploadResult>;
  updateEmployeeSchedule: (
    id: string,
    schedule: WorkSchedule,
    graceMinutes?: number
  ) => Promise<AuthActionResult>;
  checkIn: (
    employeeId: string,
    customTime24?: string
  ) => Promise<AttendanceActionResult>;
  checkOut: (
    employeeId: string,
    customTime24?: string
  ) => Promise<AttendanceActionResult>;
  markManualAttendance: (
    input: ManualAttendanceInput
  ) => Promise<AttendanceActionResult>;
  editAttendanceRecord: (
    id: string,
    patch: EditAttendancePatch
  ) => Promise<AttendanceActionResult>;
  deleteAttendanceLog: (id: string) => Promise<AuthActionResult>;
  submitLeaveRequest: (
    input: NewLeaveRequestInput
  ) => Promise<LeaveActionResult>;
  withdrawLeaveRequest: (id: string) => Promise<AuthActionResult>;
  reviewLeaveRequest: (
    id: string,
    decision: Exclude<LeaveStatus, 'Pending'>,
    reviewerNote?: string
  ) => Promise<AuthActionResult>;
  submitHalfDayRequest: (
    input: NewHalfDayRequestInput
  ) => Promise<HalfDayActionResult>;
  withdrawHalfDayRequest: (id: string) => Promise<AuthActionResult>;
  reviewHalfDayRequest: (
    id: string,
    input: ReviewHalfDayInput
  ) => Promise<HalfDayActionResult>;
  // Admin-only Automated Payroll Engine State & Actions
  payrollSettings: PayrollSettings;
  payrollRuns: Record<string, MonthlyPayrollRunSummary>;
  payrollAdjustments: Record<string, EmployeeMonthlyAdjustments>;
  getMonthlyPayroll: (month: string) => MonthlyPayrollRunSummary | null;
  runMonthlyPayroll: (month: string) => Promise<MonthlyPayrollRunSummary | null>;
  updatePayrollSettings: (next: PayrollSettings) => void;
  updateEmployeeAdjustments: (
    month: string,
    employeeId: string,
    adjustments: EmployeeMonthlyAdjustments
  ) => void;
  setPayslipStatus: (
    slipId: string,
    status: PayrollSlipStatus
  ) => Promise<AuthActionResult>;
  cyclePayslipStatus: (slipId: string) => Promise<AuthActionResult>;
  getPayslipById: (slipId: string) => ComputedPayrollSlip | null;
}

const AppContext = createContext<AppContextValue | null>(null);

async function parseJsonSafe<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function buildSlipStatusesFromDb(
  records: SerializedPayrollRecord[]
): SlipStatusMap {
  const map: SlipStatusMap = {};
  for (const row of records) {
    const slipId = buildPayslipId(row.payrollMonth, row.employeeId);
    map[slipId] = {
      status: row.status,
      paidAt: row.status === 'Paid' ? row.finalizedAt ?? row.updatedAt : undefined,
    };
  }
  return map;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [isHydrated, setIsHydrated] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [activeStaffCount, setActiveStaffCount] = useState(0);

  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [adminCredentialUpdatedAt, setAdminCredentialUpdatedAt] = useState<
    string | undefined
  >(undefined);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [designations, setDesignations] = useState<DesignationItem[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<
    AttendanceRecord[]
  >([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [halfDayRequests, setHalfDayRequests] = useState<HalfDayRequest[]>([]);
  const [companyOffDays, setCompanyOffDays] = useState<CompanyOffDay[]>([]);

  // Admin-only payroll state backed by Neon payroll_records
  const [payrollSettings, setPayrollSettings] = useState<PayrollSettings>(
    DEFAULT_PAYROLL_SETTINGS
  );
  const [payrollAdjustments, setPayrollAdjustments] = useState<
    Record<string, EmployeeMonthlyAdjustments>
  >({});
  const [slipStatuses, setSlipStatuses] = useState<SlipStatusMap>({});
  const [payrollRuns, setPayrollRuns] = useState<
    Record<string, MonthlyPayrollRunSummary>
  >({});

  const clearDomainData = useCallback(() => {
    setEmployees([]);
    setDesignations([]);
    setAttendanceRecords([]);
    setLeaveRequests([]);
    setHalfDayRequests([]);
    setCompanyOffDays([]);
    setSlipStatuses({});
    setPayrollRuns({});
    setPayrollAdjustments({});
  }, []);

  const loadAuthenticatedData = useCallback(
    async (user: CurrentUser) => {
      // Strictly isolate manager sessions: never fetch HR, employee, attendance, leave, or payroll endpoints
      if (user.role === 'manager') {
        clearDomainData();
        setApiError(null);
        setIsLoadingData(false);
        return;
      }

      setIsLoadingData(true);
      setApiError(null);
      try {
        const requests: Promise<Response>[] = [
          fetch('/api/employees', {
            cache: 'no-store',
            credentials: 'include',
          }),
          fetch('/api/attendance', {
            cache: 'no-store',
            credentials: 'include',
          }),
          fetch('/api/leaves', {
            cache: 'no-store',
            credentials: 'include',
          }),
          fetch('/api/designations', {
            cache: 'no-store',
            credentials: 'include',
          }),
          fetch('/api/half-days', {
            cache: 'no-store',
            credentials: 'include',
          }),
          fetch('/api/off-days', {
            cache: 'no-store',
            credentials: 'include',
          }),
        ];

        if (user.role === 'admin') {
          requests.push(
            fetch('/api/payroll', {
              cache: 'no-store',
              credentials: 'include',
            })
          );
        }

        const responses = await Promise.all(requests);
        const [
          empRes,
          attRes,
          leaveRes,
          desigRes,
          halfDayRes,
          offDayRes,
          payRes,
        ] = responses;

        if (
          empRes.status === 401 ||
          attRes.status === 401 ||
          leaveRes.status === 401 ||
          desigRes.status === 401 ||
          halfDayRes.status === 401 ||
          offDayRes.status === 401
        ) {
          setCurrentUser(null);
          clearDomainData();
          return;
        }

        const [
          empData,
          attData,
          leaveData,
          desigData,
          halfDayData,
          offDayData,
        ] = await Promise.all([
          parseJsonSafe<{ employees?: Employee[]; error?: string }>(empRes),
          parseJsonSafe<{ records?: AttendanceRecord[]; error?: string }>(
            attRes
          ),
          parseJsonSafe<{ leaveRequests?: LeaveRequest[]; error?: string }>(
            leaveRes
          ),
          parseJsonSafe<{ designations?: DesignationItem[]; error?: string }>(
            desigRes
          ),
          parseJsonSafe<{
            halfDayRequests?: HalfDayRequest[];
            error?: string;
          }>(halfDayRes),
          parseJsonSafe<{ offDays?: CompanyOffDay[]; error?: string }>(
            offDayRes
          ),
        ]);

        const loadedEmployees =
          empRes.ok && Array.isArray(empData?.employees)
            ? empData.employees
            : [];
        const loadedAttendance =
          attRes.ok && Array.isArray(attData?.records) ? attData.records : [];
        const loadedLeaves =
          leaveRes.ok && Array.isArray(leaveData?.leaveRequests)
            ? leaveData.leaveRequests
            : [];
        const loadedDesignations =
          desigRes.ok && Array.isArray(desigData?.designations)
            ? desigData.designations
            : [];
        const loadedHalfDays =
          halfDayRes.ok && Array.isArray(halfDayData?.halfDayRequests)
            ? halfDayData.halfDayRequests
            : [];
        const loadedOffDays =
          offDayRes.ok && Array.isArray(offDayData?.offDays)
            ? offDayData.offDays
            : [];

        setEmployees(loadedEmployees);
        setAttendanceRecords(loadedAttendance);
        setLeaveRequests(loadedLeaves);
        setDesignations(loadedDesignations);
        setHalfDayRequests(loadedHalfDays);
        setCompanyOffDays(loadedOffDays);

        if (user.role === 'admin') {
          setActiveStaffCount(
            loadedEmployees.filter((e) => e.status === 'Active').length
          );
        }

        if (user.role === 'admin' && payRes && payRes.ok) {
          const payData = await parseJsonSafe<{
            records?: SerializedPayrollRecord[];
          }>(payRes);
          const dbPayrollRows = Array.isArray(payData?.records)
            ? payData.records
            : [];
          const nextStatuses = buildSlipStatusesFromDb(dbPayrollRows);
          setSlipStatuses(nextStatuses);

          // Hydrate persisted months into payrollRuns for instant UI access
          const months = Array.from(
            new Set(dbPayrollRows.map((r) => r.payrollMonth))
          );
          const hydratedRuns: Record<string, MonthlyPayrollRunSummary> = {};
          for (const m of months) {
            const latestUpdate = dbPayrollRows
              .filter((r) => r.payrollMonth === m)
              .map((r) => r.updatedAt)
              .sort()
              .pop();
            hydratedRuns[m] = computeMonthlyPayrollRun({
              employees: loadedEmployees,
              month: m,
              attendanceRecords: loadedAttendance,
              leaveRequests: loadedLeaves,
              settings: {
                ...payrollSettings,
                holidays: Array.from(
                  new Set([
                    ...payrollSettings.holidays,
                    ...loadedOffDays.map((o) => o.offDate),
                  ])
                ),
              },
              adjustmentsByKey: payrollAdjustments,
              slipStatuses: nextStatuses,
              generatedAt: latestUpdate ?? new Date().toISOString(),
            });
          }
          setPayrollRuns(hydratedRuns);
        } else {
          setSlipStatuses({});
          setPayrollRuns({});
        }
      } catch (err) {
        console.error('[AppContext] Failed to load domain data:', err);
        setApiError(
          err instanceof Error
            ? err.message
            : 'Unable to load workspace data from the server.'
        );
      } finally {
        setIsLoadingData(false);
      }
    },
    [clearDomainData, payrollSettings, payrollAdjustments]
  );

  const hydrateFromServer = useCallback(async () => {
    try {
      const meRes = await fetch('/api/auth/me', {
        cache: 'no-store',
        credentials: 'include',
      });
      const meData = await parseJsonSafe<{
        authenticated?: boolean;
        currentUser?: CurrentUser | null;
        adminUpdatedAt?: string;
        activeStaffCount?: number;
        error?: string;
      }>(meRes);

      if (typeof meData?.activeStaffCount === 'number') {
        setActiveStaffCount(meData.activeStaffCount);
      }

      if (meRes.ok && meData?.authenticated && meData.currentUser) {
        setCurrentUser(meData.currentUser);
        setAdminCredentialUpdatedAt(meData.adminUpdatedAt);
        await loadAuthenticatedData(meData.currentUser);
      } else {
        setCurrentUser(null);
        setAdminCredentialUpdatedAt(undefined);
        clearDomainData();
      }
    } catch (err) {
      console.error('[AppContext] Initial session hydration failed:', err);
      setApiError('Unable to reach authentication server.');
    } finally {
      setIsHydrated(true);
    }
  }, [clearDomainData, loadAuthenticatedData]);

  useEffect(() => {
    if (
      typeof window !== 'undefined' &&
      window.location.pathname.startsWith('/attendance/verify')
    ) {
      setIsHydrated(true);
      return;
    }

    let active = true;
    (async () => {
      try {
        const meRes = await fetch('/api/auth/me', {
          cache: 'no-store',
          credentials: 'include',
        });
        if (!active) return;
        const meData = await parseJsonSafe<{
          authenticated?: boolean;
          currentUser?: CurrentUser | null;
          adminUpdatedAt?: string;
          activeStaffCount?: number;
          error?: string;
        }>(meRes);
        if (!active) return;

        if (typeof meData?.activeStaffCount === 'number') {
          setActiveStaffCount(meData.activeStaffCount);
        }

        if (meRes.ok && meData?.authenticated && meData.currentUser) {
          setCurrentUser(meData.currentUser);
          setAdminCredentialUpdatedAt(meData.adminUpdatedAt);
          await loadAuthenticatedData(meData.currentUser);
        } else {
          setCurrentUser(null);
          setAdminCredentialUpdatedAt(undefined);
          clearDomainData();
        }
      } catch (err) {
        if (!active) return;
        console.error('[AppContext] Initial session hydration failed:', err);
        setApiError('Unable to reach authentication server.');
      } finally {
        if (active) {
          setIsHydrated(true);
        }
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshAll = useCallback(async () => {
    if (!currentUser) {
      await hydrateFromServer();
      return;
    }
    await loadAuthenticatedData(currentUser);
  }, [currentUser, hydrateFromServer, loadAuthenticatedData]);

  const refreshAttendance = useCallback(async () => {
    if (!currentUser) return;
    try {
      const res = await fetch('/api/attendance', {
        cache: 'no-store',
        credentials: 'include',
      });
      if (res.status === 401) {
        setCurrentUser(null);
        clearDomainData();
        return;
      }
      if (!res.ok) return;
      const data = await parseJsonSafe<{ records?: AttendanceRecord[] }>(res);
      if (Array.isArray(data?.records)) {
        setAttendanceRecords(data.records);
      }
    } catch (err) {
      console.error('[AppContext] Failed to refresh attendance:', err);
    }
  }, [currentUser, clearDomainData]);

  const refreshDesignations = useCallback(async () => {
    if (!currentUser) return;
    try {
      const res = await fetch('/api/designations', {
        cache: 'no-store',
        credentials: 'include',
      });
      if (res.status === 401) {
        setCurrentUser(null);
        clearDomainData();
        return;
      }
      if (!res.ok) return;
      const data = await parseJsonSafe<{ designations?: DesignationItem[] }>(res);
      if (Array.isArray(data?.designations)) {
        setDesignations(data.designations);
      }
    } catch (err) {
      console.error('[AppContext] Failed to refresh designations:', err);
    }
  }, [currentUser, clearDomainData]);

  const refreshHalfDayRequests = useCallback(async () => {
    if (!currentUser) return;
    try {
      const res = await fetch('/api/half-days', {
        cache: 'no-store',
        credentials: 'include',
      });
      if (res.status === 401) {
        setCurrentUser(null);
        clearDomainData();
        return;
      }
      if (!res.ok) return;
      const data = await parseJsonSafe<{
        halfDayRequests?: HalfDayRequest[];
      }>(res);
      if (Array.isArray(data?.halfDayRequests)) {
        setHalfDayRequests(data.halfDayRequests);
      }
    } catch (err) {
      console.error('[AppContext] Failed to refresh half-day requests:', err);
    }
  }, [currentUser, clearDomainData]);

  const refreshCompanyOffDays = useCallback(async () => {
    if (!currentUser) return;
    try {
      const res = await fetch('/api/off-days', {
        cache: 'no-store',
        credentials: 'include',
      });
      if (res.status === 401) {
        setCurrentUser(null);
        clearDomainData();
        return;
      }
      if (!res.ok) return;
      const data = await parseJsonSafe<{ offDays?: CompanyOffDay[] }>(res);
      if (Array.isArray(data?.offDays)) {
        setCompanyOffDays(data.offDays);
      }
    } catch (err) {
      console.error('[AppContext] Failed to refresh company off-days:', err);
    }
  }, [currentUser, clearDomainData]);

  const addCompanyOffDay = useCallback(
    async (
      input: NewCompanyOffDayInput
    ): Promise<CompanyOffDayActionResult> => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'Unauthorized action.' };
      }
      try {
        const res = await fetch('/api/off-days', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(input),
        });
        const data = await parseJsonSafe<{
          offDay?: CompanyOffDay;
          error?: string;
        }>(res);
        if (!res.ok || !data?.offDay) {
          return {
            ok: false,
            error: data?.error || 'Failed to add company off-day.',
          };
        }
        setCompanyOffDays((prev) =>
          [...prev, data.offDay!].sort((a, b) =>
            a.offDate.localeCompare(b.offDate)
          )
        );
        return { ok: true, offDay: data.offDay };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while adding company off-day.',
        };
      }
    },
    [currentUser]
  );

  const deleteCompanyOffDay = useCallback(
    async (id: string): Promise<AuthActionResult> => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'Unauthorized action.' };
      }
      try {
        const res = await fetch(`/api/off-days/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'include',
          cache: 'no-store',
        });
        const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
        if (!res.ok) {
          return {
            ok: false,
            error: data?.error || 'Failed to delete company off-day.',
          };
        }
        setCompanyOffDays((prev) => prev.filter((item) => item.id !== id));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while deleting company off-day.',
        };
      }
    },
    [currentUser]
  );

  const addDesignation = useCallback(
    async (name: string): Promise<DesignationActionResult> => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'Unauthorized action.' };
      }
      const trimmed = name.trim();
      if (!trimmed) {
        return { ok: false, error: 'Designation name is required.' };
      }
      try {
        const res = await fetch('/api/designations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ name: trimmed }),
        });
        const data = await parseJsonSafe<{
          designation?: DesignationItem;
          error?: string;
        }>(res);
        if (!res.ok || !data?.designation) {
          return {
            ok: false,
            error: data?.error || 'Failed to add designation.',
          };
        }
        setDesignations((prev) =>
          [...prev, data.designation!].sort((a, b) =>
            a.name.localeCompare(b.name)
          )
        );
        return { ok: true, designation: data.designation };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while adding designation.',
        };
      }
    },
    [currentUser]
  );

  const deleteDesignation = useCallback(
    async (id: string): Promise<AuthActionResult> => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'Unauthorized action.' };
      }
      try {
        const res = await fetch(`/api/designations/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'include',
          cache: 'no-store',
        });
        const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
        if (!res.ok) {
          return {
            ok: false,
            error: data?.error || 'Failed to delete designation.',
          };
        }
        setDesignations((prev) => prev.filter((d) => d.id !== id));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while deleting designation.',
        };
      }
    },
    [currentUser]
  );

  // -------------------------------------------------------------------------
  // Authentication Actions
  // -------------------------------------------------------------------------

  const loginAsAdmin = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      if (!email.trim() || !password) {
        return {
          ok: false,
          error: 'Please enter both administrator email/username and password.',
        };
      }
      try {
        const res = await fetch('/api/auth/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ email: email.trim(), password }),
        });
        const data = await parseJsonSafe<{
          ok?: boolean;
          currentUser?: CurrentUser;
          adminUpdatedAt?: string;
          error?: string;
        }>(res);

        if (!res.ok || !data?.currentUser) {
          return {
            ok: false,
            error:
              data?.error || 'Invalid administrator email/username or password.',
          };
        }

        setCurrentUser(data.currentUser);
        setAdminCredentialUpdatedAt(data.adminUpdatedAt);
        await loadAuthenticatedData(data.currentUser);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while signing in.',
        };
      }
    },
    [loadAuthenticatedData]
  );

  const loginAsEmployee = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      if (!email.trim() || !password) {
        return {
          ok: false,
          error: 'Please enter both your employee email and password.',
        };
      }
      try {
        const res = await fetch('/api/auth/employee/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ email: email.trim(), password }),
        });
        const data = await parseJsonSafe<{
          ok?: boolean;
          currentUser?: CurrentUser;
          error?: string;
        }>(res);

        if (!res.ok || !data?.currentUser) {
          return {
            ok: false,
            error: data?.error || 'Invalid employee email or password.',
          };
        }

        setCurrentUser(data.currentUser);
        setAdminCredentialUpdatedAt(undefined);
        await loadAuthenticatedData(data.currentUser);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while signing in.',
        };
      }
    },
    [loadAuthenticatedData]
  );

  const loginManager = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      if (!email.trim() || !password) {
        return {
          ok: false,
          error: 'Please enter both your manager email and password.',
        };
      }
      try {
        const res = await fetch('/api/auth/manager/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ email: email.trim(), password }),
        });
        const data = await parseJsonSafe<{
          ok?: boolean;
          currentUser?: CurrentUser;
          error?: string;
        }>(res);

        if (!res.ok || !data?.currentUser) {
          return {
            ok: false,
            error: data?.error || 'Invalid manager email or password.',
          };
        }

        setCurrentUser(data.currentUser);
        setAdminCredentialUpdatedAt(undefined);
        await loadAuthenticatedData(data.currentUser);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while signing in.',
        };
      }
    },
    [loadAuthenticatedData]
  );

  const updateAdminPassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string,
      nextEmail?: string
    ): Promise<AuthActionResult> => {
      if (currentUser?.role !== 'admin') {
        return {
          ok: false,
          error: 'Unauthorized: Administrator privileges required.',
        };
      }
      try {
        const res = await fetch('/api/admin/credentials', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ currentPassword, newPassword, nextEmail }),
        });
        const data = await parseJsonSafe<{
          ok?: boolean;
          currentUser?: CurrentUser;
          adminUpdatedAt?: string;
          error?: string;
        }>(res);

        if (!res.ok) {
          return {
            ok: false,
            error: data?.error || 'Failed to update administrator credentials.',
          };
        }

        if (data?.currentUser) {
          setCurrentUser(data.currentUser);
        }
        if (data?.adminUpdatedAt) {
          setAdminCredentialUpdatedAt(data.adminUpdatedAt);
        }
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while updating credentials.',
        };
      }
    },
    [currentUser]
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
      });
    } catch {
      // Clear local session state even if network call fails
    } finally {
      setCurrentUser(null);
      setAdminCredentialUpdatedAt(undefined);
      clearDomainData();
    }
  }, [clearDomainData]);

  // -------------------------------------------------------------------------
  // Employee CRUD + Cloudinary Avatar Upload (Admin-only)
  // -------------------------------------------------------------------------

  const uploadEmployeeAvatar = useCallback(
    async (file: File): Promise<AvatarUploadResult> => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'Unauthorized action.' };
      }
      try {
        const formData = new FormData();
        formData.append('file', file);

        const res = await fetch('/api/employees/avatar', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          body: formData,
        });
        const data = await parseJsonSafe<{
          avatarUrl?: string;
          avatarPublicId?: string;
          error?: string;
        }>(res);

        if (!res.ok || !data?.avatarUrl) {
          return {
            ok: false,
            error: data?.error || 'Failed to upload profile photo.',
          };
        }

        return {
          ok: true,
          avatarUrl: data.avatarUrl,
          avatarPublicId: data.avatarPublicId,
        };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while uploading image.',
        };
      }
    },
    [currentUser]
  );

  const addEmployee = useCallback(
    async (input: NewEmployeeInput): Promise<AuthActionResult> => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'Unauthorized action.' };
      }
      try {
        const res = await fetch('/api/employees', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(input),
        });
        const data = await parseJsonSafe<{
          employee?: Employee;
          error?: string;
        }>(res);

        if (!res.ok || !data?.employee) {
          return {
            ok: false,
            error: data?.error || 'Failed to create employee.',
          };
        }

        setEmployees((prev) => {
          const next = [data.employee!, ...prev];
          setActiveStaffCount(next.filter((e) => e.status === 'Active').length);
          return next;
        });
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while creating employee.',
        };
      }
    },
    [currentUser]
  );

  const updateEmployee = useCallback(
    async (
      id: string,
      patch: Partial<NewEmployeeInput>
    ): Promise<AuthActionResult> => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'Unauthorized action.' };
      }
      try {
        const res = await fetch(`/api/employees/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(patch),
        });
        const data = await parseJsonSafe<{
          employee?: Employee;
          error?: string;
        }>(res);

        if (!res.ok || !data?.employee) {
          return {
            ok: false,
            error: data?.error || 'Failed to update employee.',
          };
        }

        setEmployees((prev) => {
          const next = prev.map((emp) =>
            emp.id === id ? data.employee! : emp
          );
          setActiveStaffCount(next.filter((e) => e.status === 'Active').length);
          return next;
        });
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while updating employee.',
        };
      }
    },
    [currentUser]
  );

  const deleteEmployee = useCallback(
    async (id: string): Promise<AuthActionResult> => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'Unauthorized action.' };
      }
      try {
        const res = await fetch(`/api/employees/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'include',
          cache: 'no-store',
        });
        const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
        if (!res.ok) {
          return {
            ok: false,
            error: data?.error || 'Failed to delete employee.',
          };
        }

        setEmployees((prev) => {
          const next = prev.filter((emp) => emp.id !== id);
          setActiveStaffCount(next.filter((e) => e.status === 'Active').length);
          return next;
        });
        setAttendanceRecords((prev) =>
          prev.filter((rec) => rec.employeeId !== id)
        );
        setLeaveRequests((prev) => prev.filter((req) => req.employeeId !== id));
        setHalfDayRequests((prev) =>
          prev.filter((req) => req.employeeId !== id)
        );
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while deleting employee.',
        };
      }
    },
    [currentUser]
  );

  const updateEmployeeSchedule = useCallback(
    async (
      id: string,
      schedule: WorkSchedule,
      graceMinutes?: number
    ): Promise<AuthActionResult> => {
      return updateEmployee(id, {
        schedule,
        ...(graceMinutes !== undefined ? { graceMinutes } : {}),
      });
    },
    [updateEmployee]
  );

  // -------------------------------------------------------------------------
  // Attendance Actions (Asia/Karachi enforced server-side)
  // -------------------------------------------------------------------------

  const upsertAttendanceInState = useCallback((record: AttendanceRecord) => {
    setAttendanceRecords((prev) => {
      const idx = prev.findIndex(
        (r) =>
          r.id === record.id ||
          (r.employeeId === record.employeeId && r.date === record.date)
      );
      const next = [...prev];
      if (idx !== -1) {
        next[idx] = record;
      } else {
        next.unshift(record);
      }
      next.sort((a, b) => b.date.localeCompare(a.date));
      return next;
    });
  }, []);

  const checkIn = useCallback(
    async (
      employeeId: string,
      customTime24?: string
    ): Promise<AttendanceActionResult> => {
      if (!currentUser) {
        return { ok: false, error: 'Please sign in first.' };
      }
      try {
        const res = await fetch('/api/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({
            action: 'checkIn',
            employeeId,
            customTime24,
          }),
        });
        const data = await parseJsonSafe<{
          record?: AttendanceRecord;
          error?: string;
        }>(res);

        if (!res.ok || !data?.record) {
          return {
            ok: false,
            error: data?.error || 'Failed to record check-in.',
          };
        }

        upsertAttendanceInState(data.record);
        return { ok: true, record: data.record };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while checking in.',
        };
      }
    },
    [currentUser, upsertAttendanceInState]
  );

  const checkOut = useCallback(
    async (
      employeeId: string,
      customTime24?: string
    ): Promise<AttendanceActionResult> => {
      if (!currentUser) {
        return { ok: false, error: 'Please sign in first.' };
      }
      try {
        const res = await fetch('/api/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({
            action: 'checkOut',
            employeeId,
            customTime24,
          }),
        });
        const data = await parseJsonSafe<{
          record?: AttendanceRecord;
          error?: string;
        }>(res);

        if (!res.ok || !data?.record) {
          return {
            ok: false,
            error: data?.error || 'Failed to record check-out.',
          };
        }

        upsertAttendanceInState(data.record);
        return { ok: true, record: data.record };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while checking out.',
        };
      }
    },
    [currentUser, upsertAttendanceInState]
  );

  const markManualAttendance = useCallback(
    async (input: ManualAttendanceInput): Promise<AttendanceActionResult> => {
      if (currentUser?.role !== 'admin') {
        return {
          ok: false,
          error: 'Only administrators can mark manual attendance.',
        };
      }
      try {
        const res = await fetch('/api/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({
            action: 'manual',
            ...input,
          }),
        });
        const data = await parseJsonSafe<{
          record?: AttendanceRecord;
          error?: string;
        }>(res);

        if (!res.ok || !data?.record) {
          return {
            ok: false,
            error: data?.error || 'Failed to save attendance record.',
          };
        }

        upsertAttendanceInState(data.record);
        return { ok: true, record: data.record };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while saving attendance.',
        };
      }
    },
    [currentUser, upsertAttendanceInState]
  );

  const editAttendanceRecord = useCallback(
    async (
      id: string,
      patch: EditAttendancePatch
    ): Promise<AttendanceActionResult> => {
      if (currentUser?.role !== 'admin') {
        return {
          ok: false,
          error: 'Only administrators can edit attendance records.',
        };
      }
      try {
        const res = await fetch(`/api/attendance/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(patch),
        });
        const data = await parseJsonSafe<{
          record?: AttendanceRecord;
          error?: string;
        }>(res);

        if (!res.ok || !data?.record) {
          return {
            ok: false,
            error: data?.error || 'Failed to update attendance record.',
          };
        }

        upsertAttendanceInState(data.record);
        return { ok: true, record: data.record };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while editing attendance.',
        };
      }
    },
    [currentUser, upsertAttendanceInState]
  );

  const deleteAttendanceLog = useCallback(
    async (id: string): Promise<AuthActionResult> => {
      if (currentUser?.role !== 'admin') {
        return {
          ok: false,
          error: 'Only administrators can delete attendance records.',
        };
      }
      try {
        const res = await fetch(`/api/attendance/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'include',
          cache: 'no-store',
        });
        const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
        if (!res.ok) {
          return {
            ok: false,
            error: data?.error || 'Failed to delete attendance record.',
          };
        }
        setAttendanceRecords((prev) => prev.filter((rec) => rec.id !== id));
        await refreshAttendance();
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while deleting attendance record.',
        };
      }
    },
    [currentUser, refreshAttendance]
  );

  // -------------------------------------------------------------------------
  // Leave Management Actions
  // -------------------------------------------------------------------------

  const submitLeaveRequest = useCallback(
    async (input: NewLeaveRequestInput): Promise<LeaveActionResult> => {
      if (!currentUser) {
        return { ok: false, error: 'Please sign in first.' };
      }
      try {
        const res = await fetch('/api/leaves', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(input),
        });
        const data = await parseJsonSafe<{
          leaveRequest?: LeaveRequest;
          error?: string;
        }>(res);

        if (!res.ok || !data?.leaveRequest) {
          return {
            ok: false,
            error: data?.error || 'Failed to submit leave request.',
          };
        }

        setLeaveRequests((prev) => [data.leaveRequest!, ...prev]);
        return { ok: true, leaveRequest: data.leaveRequest };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while submitting leave request.',
        };
      }
    },
    [currentUser]
  );

  const withdrawLeaveRequest = useCallback(
    async (id: string): Promise<AuthActionResult> => {
      if (!currentUser) {
        return { ok: false, error: 'Please sign in first.' };
      }
      try {
        const res = await fetch(`/api/leaves/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'include',
          cache: 'no-store',
        });
        const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
        if (!res.ok) {
          return {
            ok: false,
            error: data?.error || 'Failed to withdraw leave request.',
          };
        }

        setLeaveRequests((prev) => prev.filter((req) => req.id !== id));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while withdrawing leave request.',
        };
      }
    },
    [currentUser]
  );

  const reviewLeaveRequest = useCallback(
    async (
      id: string,
      decision: Exclude<LeaveStatus, 'Pending'>,
      reviewerNote?: string
    ): Promise<AuthActionResult> => {
      if (currentUser?.role !== 'admin') {
        return {
          ok: false,
          error: 'Only administrators can review leave requests.',
        };
      }
      try {
        const res = await fetch(`/api/leaves/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ decision, reviewerNote }),
        });
        const data = await parseJsonSafe<{
          leaveRequest?: LeaveRequest;
          error?: string;
        }>(res);

        if (!res.ok || !data?.leaveRequest) {
          return {
            ok: false,
            error: data?.error || 'Failed to update leave request.',
          };
        }

        setLeaveRequests((prev) =>
          prev.map((req) => (req.id === id ? data.leaveRequest! : req))
        );

        // Refresh attendance logs because leave approval/rejection syncs attendance_logs in Neon
        const attRes = await fetch('/api/attendance', {
          cache: 'no-store',
          credentials: 'include',
        });
        if (attRes.ok) {
          const attData = await parseJsonSafe<{ records?: AttendanceRecord[] }>(
            attRes
          );
          if (Array.isArray(attData?.records)) {
            setAttendanceRecords(attData.records);
          }
        }

        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while reviewing leave request.',
        };
      }
    },
    [currentUser]
  );

  // -------------------------------------------------------------------------
  // Half-Day Request Actions (Employee Self-Service + Admin Review)
  // -------------------------------------------------------------------------

  const submitHalfDayRequest = useCallback(
    async (input: NewHalfDayRequestInput): Promise<HalfDayActionResult> => {
      if (currentUser?.role !== 'employee') {
        return {
          ok: false,
          error: 'Only active employees can submit half-day requests.',
        };
      }
      try {
        const res = await fetch('/api/half-days', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(input),
        });
        const data = await parseJsonSafe<{
          halfDayRequest?: HalfDayRequest;
          error?: string;
        }>(res);

        if (!res.ok || !data?.halfDayRequest) {
          return {
            ok: false,
            error: data?.error || 'Failed to submit half-day request.',
          };
        }

        setHalfDayRequests((prev) => [data.halfDayRequest!, ...prev]);
        return { ok: true, halfDayRequest: data.halfDayRequest };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while submitting half-day request.',
        };
      }
    },
    [currentUser]
  );

  const withdrawHalfDayRequest = useCallback(
    async (id: string): Promise<AuthActionResult> => {
      if (!currentUser) {
        return { ok: false, error: 'Please sign in first.' };
      }
      try {
        const res = await fetch(`/api/half-days/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'include',
          cache: 'no-store',
        });
        const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
        if (!res.ok) {
          return {
            ok: false,
            error: data?.error || 'Failed to withdraw half-day request.',
          };
        }

        setHalfDayRequests((prev) => prev.filter((req) => req.id !== id));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while withdrawing half-day request.',
        };
      }
    },
    [currentUser]
  );

  const reviewHalfDayRequest = useCallback(
    async (
      id: string,
      input: ReviewHalfDayInput
    ): Promise<HalfDayActionResult> => {
      if (currentUser?.role !== 'admin') {
        return {
          ok: false,
          error: 'Only administrators can review half-day requests.',
        };
      }
      try {
        const res = await fetch(`/api/half-days/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(input),
        });
        const data = await parseJsonSafe<{
          halfDayRequest?: HalfDayRequest;
          error?: string;
        }>(res);

        if (!res.ok || !data?.halfDayRequest) {
          return {
            ok: false,
            error: data?.error || 'Failed to update half-day request.',
          };
        }

        await Promise.all([refreshHalfDayRequests(), refreshAttendance()]);
        return { ok: true, halfDayRequest: data.halfDayRequest };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while reviewing half-day request.',
        };
      }
    },
    [currentUser, refreshHalfDayRequests, refreshAttendance]
  );

  // -------------------------------------------------------------------------
  // Scoped Role Projections
  // -------------------------------------------------------------------------

  const role: UserRole | null = currentUser?.role ?? null;
  const activeEmployeeId =
    currentUser?.role === 'employee' ? currentUser.employeeId : '';

  const activeEmployee = useMemo(() => {
    if (currentUser?.role !== 'employee') return undefined;
    const matched = employees.find((e) => e.id === currentUser.employeeId);
    if (!matched) return undefined;
    return { ...matched, monthlyBaseSalary: 0 };
  }, [employees, currentUser]);

  const scopedEmployees = useMemo(() => {
    if (currentUser?.role === 'employee') {
      return activeEmployee ? [activeEmployee] : [];
    }
    if (currentUser?.role === 'admin') {
      return employees;
    }
    return [];
  }, [currentUser, activeEmployee, employees]);

  const scopedAttendance = useMemo(() => {
    if (currentUser?.role === 'employee') {
      return attendanceRecords.filter(
        (r) => r.employeeId === currentUser.employeeId
      );
    }
    if (!currentUser) return [];
    return attendanceRecords;
  }, [currentUser, attendanceRecords]);

  const scopedLeaves = useMemo(() => {
    if (currentUser?.role === 'employee') {
      return leaveRequests.filter(
        (l) => l.employeeId === currentUser.employeeId
      );
    }
    if (!currentUser) return [];
    return leaveRequests;
  }, [currentUser, leaveRequests]);

  const scopedHalfDays = useMemo(() => {
    if (currentUser?.role === 'employee') {
      return halfDayRequests.filter(
        (r) => r.employeeId === currentUser.employeeId
      );
    }
    if (!currentUser) return [];
    return halfDayRequests;
  }, [currentUser, halfDayRequests]);

  // -------------------------------------------------------------------------
  // Admin-only Automated Payroll Engine Actions (Persisted in Neon)
  // -------------------------------------------------------------------------

  const effectivePayrollSettings = useMemo<PayrollSettings>(() => {
    const offDates = companyOffDays.map((o) => o.offDate);
    return {
      ...payrollSettings,
      holidays: Array.from(new Set([...payrollSettings.holidays, ...offDates])),
    };
  }, [payrollSettings, companyOffDays]);

  const getMonthlyPayroll = useCallback(
    (month: string): MonthlyPayrollRunSummary | null => {
      if (currentUser?.role !== 'admin') return null;
      const existingRun = payrollRuns[month];
      return computeMonthlyPayrollRun({
        employees,
        month,
        attendanceRecords,
        leaveRequests,
        settings: effectivePayrollSettings,
        adjustmentsByKey: payrollAdjustments,
        slipStatuses,
        generatedAt: existingRun?.generatedAt ?? new Date().toISOString(),
      });
    },
    [
      currentUser?.role,
      employees,
      attendanceRecords,
      leaveRequests,
      payrollRuns,
      effectivePayrollSettings,
      payrollAdjustments,
      slipStatuses,
    ]
  );

  const runMonthlyPayroll = useCallback(
    async (month: string): Promise<MonthlyPayrollRunSummary | null> => {
      if (currentUser?.role !== 'admin') return null;
      try {
        const res = await fetch('/api/payroll', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({
            month,
            settings: effectivePayrollSettings,
            adjustmentsByKey: payrollAdjustments,
          }),
        });
        const data = await parseJsonSafe<{
          run?: MonthlyPayrollRunSummary;
          records?: SerializedPayrollRecord[];
          error?: string;
        }>(res);

        if (!res.ok || !data?.run) {
          setApiError(data?.error || 'Failed to persist payroll calculation.');
          return null;
        }

        if (Array.isArray(data.records)) {
          setSlipStatuses((prev) => ({
            ...prev,
            ...buildSlipStatusesFromDb(data.records!),
          }));
        }

        setPayrollRuns((prev) => ({
          ...prev,
          [month]: data.run!,
        }));

        return data.run;
      } catch (err) {
        setApiError(
          err instanceof Error
            ? err.message
            : 'Network error while running payroll.'
        );
        return null;
      }
    },
    [currentUser?.role, effectivePayrollSettings, payrollAdjustments]
  );

  const updatePayrollSettings = useCallback(
    (nextSettings: PayrollSettings) => {
      if (currentUser?.role !== 'admin') return;
      setPayrollSettings(nextSettings);
      setPayrollRuns((prev) => {
        const refreshed: Record<string, MonthlyPayrollRunSummary> = {};
        for (const m of Object.keys(prev)) {
          refreshed[m] = computeMonthlyPayrollRun({
            employees,
            month: m,
            attendanceRecords,
            leaveRequests,
            settings: nextSettings,
            adjustmentsByKey: payrollAdjustments,
            slipStatuses,
            generatedAt: new Date().toISOString(),
          });
        }
        return refreshed;
      });
    },
    [
      currentUser?.role,
      employees,
      attendanceRecords,
      leaveRequests,
      payrollAdjustments,
      slipStatuses,
    ]
  );

  const updateEmployeeAdjustments = useCallback(
    (
      month: string,
      employeeId: string,
      adjustments: EmployeeMonthlyAdjustments
    ) => {
      if (currentUser?.role !== 'admin') return;
      const key = buildAdjustmentKey(month, employeeId);
      setPayrollAdjustments((prev) => {
        const nextAdjustments = {
          ...prev,
          [key]: adjustments,
        };
        const updatedRun = computeMonthlyPayrollRun({
          employees,
          month,
          attendanceRecords,
          leaveRequests,
          settings: payrollSettings,
          adjustmentsByKey: nextAdjustments,
          slipStatuses,
          generatedAt: new Date().toISOString(),
        });
        setPayrollRuns((prevRuns) => ({
          ...prevRuns,
          [month]: updatedRun,
        }));
        return nextAdjustments;
      });
    },
    [
      currentUser?.role,
      employees,
      attendanceRecords,
      leaveRequests,
      payrollSettings,
      slipStatuses,
    ]
  );

  const setPayslipStatus = useCallback(
    async (
      slipId: string,
      status: PayrollSlipStatus
    ): Promise<AuthActionResult> => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'Unauthorized action.' };
      }
      try {
        const res = await fetch(`/api/payroll/${encodeURIComponent(slipId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ status }),
        });
        const data = await parseJsonSafe<{
          record?: SerializedPayrollRecord;
          error?: string;
        }>(res);

        if (!res.ok || !data?.record) {
          return {
            ok: false,
            error: data?.error || 'Failed to update payslip status.',
          };
        }

        const parsed = parsePayslipId(slipId);
        const paidAt =
          status === 'Paid'
            ? data.record.finalizedAt ?? new Date().toISOString()
            : undefined;

        setSlipStatuses((prev) => {
          const next = {
            ...prev,
            [slipId]: { status, paidAt },
          };
          if (parsed) {
            setPayrollRuns((prevRuns) => ({
              ...prevRuns,
              [parsed.month]: computeMonthlyPayrollRun({
                employees,
                month: parsed.month,
                attendanceRecords,
                leaveRequests,
                settings: effectivePayrollSettings,
                adjustmentsByKey: payrollAdjustments,
                slipStatuses: next,
                generatedAt:
                  prevRuns[parsed.month]?.generatedAt ??
                  new Date().toISOString(),
              }),
            }));
          }
          return next;
        });

        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Network error while updating payslip status.',
        };
      }
    },
    [
      currentUser?.role,
      employees,
      attendanceRecords,
      leaveRequests,
      effectivePayrollSettings,
      payrollAdjustments,
    ]
  );

  const cyclePayslipStatus = useCallback(
    async (slipId: string): Promise<AuthActionResult> => {
      if (currentUser?.role !== 'admin') {
        return { ok: false, error: 'Unauthorized action.' };
      }
      const current = slipStatuses[slipId]?.status ?? 'Draft';
      const next: PayrollSlipStatus =
        current === 'Draft'
          ? 'Approved'
          : current === 'Approved'
            ? 'Paid'
            : 'Draft';
      return setPayslipStatus(slipId, next);
    },
    [currentUser?.role, slipStatuses, setPayslipStatus]
  );

  const getPayslipById = useCallback(
    (slipId: string): ComputedPayrollSlip | null => {
      if (currentUser?.role !== 'admin') return null;
      const parsed = parsePayslipId(slipId);
      if (!parsed) return null;

      const employee = employees.find((e) => e.id === parsed.employeeId);
      if (!employee) return null;

      const adjKey = buildAdjustmentKey(parsed.month, employee.id);
      const savedStatus =
        slipStatuses[buildPayslipId(parsed.month, employee.id)];
      const existingRun = payrollRuns[parsed.month];

      return computeEmployeePayrollSlip({
        employee,
        month: parsed.month,
        attendanceRecords,
        leaveRequests,
        settings: payrollSettings,
        adjustments: payrollAdjustments[adjKey] ?? EMPTY_ADJUSTMENTS,
        status: savedStatus?.status ?? 'Draft',
        paidAt: savedStatus?.paidAt,
        generatedAt: existingRun?.generatedAt ?? new Date().toISOString(),
      });
    },
    [
      currentUser?.role,
      employees,
      attendanceRecords,
      leaveRequests,
      payrollSettings,
      payrollAdjustments,
      slipStatuses,
      payrollRuns,
    ]
  );

  const isAdminSession = currentUser?.role === 'admin';

  const value = useMemo<AppContextValue>(
    () => ({
      isHydrated,
      isLoadingData,
      apiError,
      activeStaffCount,
      employees: scopedEmployees,
      designations,
      attendanceRecords: scopedAttendance,
      leaveRequests: scopedLeaves,
      halfDayRequests: scopedHalfDays,
      companyOffDays,
      currentUser,
      role,
      activeEmployeeId,
      activeEmployee,
      adminEmail: isAdminSession ? currentUser.email : '',
      adminCredentialUpdatedAt: isAdminSession
        ? adminCredentialUpdatedAt
        : undefined,
      refreshAll,
      refreshAttendance,
      refreshDesignations,
      refreshHalfDayRequests,
      refreshCompanyOffDays,
      addDesignation,
      deleteDesignation,
      addCompanyOffDay,
      deleteCompanyOffDay,
      loginAsAdmin,
      loginAsEmployee,
      loginManager,
      updateAdminPassword,
      logout,
      addEmployee,
      updateEmployee,
      deleteEmployee,
      uploadEmployeeAvatar,
      updateEmployeeSchedule,
      checkIn,
      checkOut,
      markManualAttendance,
      editAttendanceRecord,
      deleteAttendanceLog,
      submitLeaveRequest,
      withdrawLeaveRequest,
      reviewLeaveRequest,
      submitHalfDayRequest,
      withdrawHalfDayRequest,
      reviewHalfDayRequest,
      payrollSettings: isAdminSession
        ? payrollSettings
        : DEFAULT_PAYROLL_SETTINGS,
      payrollRuns: isAdminSession ? payrollRuns : {},
      payrollAdjustments: isAdminSession ? payrollAdjustments : {},
      getMonthlyPayroll,
      runMonthlyPayroll,
      updatePayrollSettings,
      updateEmployeeAdjustments,
      setPayslipStatus,
      cyclePayslipStatus,
      getPayslipById,
    }),
    [
      isHydrated,
      isLoadingData,
      apiError,
      activeStaffCount,
      scopedEmployees,
      designations,
      scopedAttendance,
      scopedLeaves,
      scopedHalfDays,
      companyOffDays,
      currentUser,
      role,
      activeEmployeeId,
      activeEmployee,
      isAdminSession,
      adminCredentialUpdatedAt,
      refreshAll,
      refreshAttendance,
      refreshDesignations,
      refreshHalfDayRequests,
      refreshCompanyOffDays,
      addDesignation,
      deleteDesignation,
      addCompanyOffDay,
      deleteCompanyOffDay,
      loginAsAdmin,
      loginAsEmployee,
      loginManager,
      updateAdminPassword,
      logout,
      addEmployee,
      updateEmployee,
      deleteEmployee,
      uploadEmployeeAvatar,
      updateEmployeeSchedule,
      checkIn,
      checkOut,
      markManualAttendance,
      editAttendanceRecord,
      deleteAttendanceLog,
      submitLeaveRequest,
      withdrawLeaveRequest,
      reviewLeaveRequest,
      submitHalfDayRequest,
      withdrawHalfDayRequest,
      reviewHalfDayRequest,
      payrollSettings,
      payrollRuns,
      payrollAdjustments,
      getMonthlyPayroll,
      runMonthlyPayroll,
      updatePayrollSettings,
      updateEmployeeAdjustments,
      setPayslipStatus,
      cyclePayslipStatus,
      getPayslipById,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
