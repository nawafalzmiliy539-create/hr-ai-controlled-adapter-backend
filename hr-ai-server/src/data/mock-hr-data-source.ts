import { Injectable } from "@nestjs/common";
import type {
  DataQualityFlag,
  DepartmentCount,
  EmployeeCount,
  EmployeeFilters,
  HrDataSource,
  HrRequestContext,
  HrToolResult,
  PaginatedEmployees,
  SafeEmployee,
  UpcomingBirthday,
} from "../contracts";
import { loadControlledFixture, type ControlledEmployee } from "./controlled-employee-adapter";

const fixture = loadControlledFixture();
const SAFE_DATA_ERROR = "HR data is temporarily unavailable.";

function scopedEmployees(context: HrRequestContext): HrToolResult<ControlledEmployee[]> {
  if (!fixture.ok) return { success: false, error: SAFE_DATA_ERROR };
  if (context.companyId !== fixture.companyId) return { success: true, data: [] };
  return { success: true, data: fixture.employees };
}

function safeEmployee(employee: ControlledEmployee): SafeEmployee {
  return {
    employeeId: employee.employeeId,
    fullName: employee.fullName,
    department: employee.department,
    jobTitle: employee.jobTitle,
    status: employee.employeeStatus,
  };
}

function daysUntil(referenceDate: string, monthDay: string): number {
  const reference = new Date(`${referenceDate}T00:00:00Z`);
  const [month, day] = monthDay.split("-").map(Number);
  let birthday = new Date(Date.UTC(reference.getUTCFullYear(), month - 1, day));
  if (birthday.getTime() <= reference.getTime()) {
    birthday = new Date(Date.UTC(reference.getUTCFullYear() + 1, month - 1, day));
  }
  return Math.round((birthday.getTime() - reference.getTime()) / 86_400_000);
}

@Injectable()
export class MockHrDataSource implements HrDataSource {
  getEmployeeCount(context: HrRequestContext): HrToolResult<EmployeeCount> {
    const result = scopedEmployees(context);
    if (!result.success || !result.data) return { success: false, error: SAFE_DATA_ERROR };
    return {
      success: true,
      data: {
        total: result.data.length,
        active: result.data.filter((employee) => employee.employeeStatus === "active").length,
        onLeave: result.data.filter((employee) => employee.employeeStatus === "on_leave").length,
        terminated: result.data.filter((employee) => employee.employeeStatus === "terminated").length,
      },
    };
  }

 filterEmployees(
    context: HrRequestContext,
    filters: EmployeeFilters = {},
  ): HrToolResult<PaginatedEmployees> {
    const result = scopedEmployees(context);
    if (!result.success || !result.data) return { success: false, error: SAFE_DATA_ERROR };
    const search = filters.search?.trim().toLocaleLowerCase("en") ?? "";
    const department = filters.department?.trim().toLocaleLowerCase("en");
    const limit = Math.min(100, Math.max(1, Math.trunc(filters.limit ?? 25)));
    const matching = result.data.filter((employee) => {
      const matchesSearch = !search || [
        employee.fullName,
        employee.employeeId,
        employee.department ?? "",
        employee.jobTitle ?? "",
      ].some((value) => value.toLocaleLowerCase("en").includes(search));
      const matchesDepartment = !department || employee.department?.toLocaleLowerCase("en") === department;
      const matchesStatus = !filters.status || employee.employeeStatus === filters.status;
      return matchesSearch && matchesDepartment && matchesStatus;
    });
    const totalMatching = matching.length;
    const totalPages = Math.max(1, Math.ceil(totalMatching / limit));
    const page = Math.min(totalPages, Math.max(1, Math.trunc(filters.page ?? 1)));
    const start = (page - 1) * limit;
    const employees = matching.slice(start, start + limit).map(safeEmployee);
    return {
      success: true,
      data: { employees, pagination: { page, limit, totalMatching, totalPages } },
    };
  }

  getDepartmentMix(context: HrRequestContext): HrToolResult<DepartmentCount[]> {
    const result = scopedEmployees(context);
    if (!result.success || !result.data) return { success: false, error: SAFE_DATA_ERROR };
    const counts = new Map<string, number>();
    for (const employee of result.data) {
      const department = employee.department ?? "Unassigned";
      counts.set(department, (counts.get(department) ?? 0) + 1);
    }
    return {
      success: true,
      data: [...counts.entries()]
        .map(([department, count]) => ({ department, count }))
        .sort((left, right) => right.count - left.count || left.department.localeCompare(right.department)),
    };
  }

  getDataQualityFlags(context: HrRequestContext): HrToolResult<DataQualityFlag[]> {
    const result = scopedEmployees(context);
    if (!result.success || !result.data) return { success: false, error: SAFE_DATA_ERROR };
    const data = result.data.flatMap((employee) => {
      const flags: DataQualityFlag["flags"] = [];
      if (!employee.department) flags.push("MISSING_DEPARTMENT");
      if (!employee.jobTitle) flags.push("MISSING_JOB_TITLE");
      if (!employee.employeeCode) flags.push("MISSING_EMPLOYEE_CODE");
      return flags.length > 0 ? [{ employeeId: employee.employeeId, flags }] : [];
    });
    return { success: true, data };
  }

  getUpcomingBirthdays(
    context: HrRequestContext,
    daysAhead = 30,
  ): HrToolResult<UpcomingBirthday[]> {
    const result = scopedEmployees(context);
    if (!result.success || !result.data) return { success: false, error: SAFE_DATA_ERROR };
    if (!fixture.ok) return { success: false, error: SAFE_DATA_ERROR };
    const windowDays = daysAhead === 7 ? 7 : 30;
    const data = result.data
      .map((employee) => {
        const birthdayMonthDay = employee.dateOfBirth.slice(5);
        return {
          employeeId: employee.employeeId,
          fullName: employee.fullName,
          birthdayMonthDay,
          daysUntil: daysUntil(fixture.referenceDate, birthdayMonthDay),
        };
      })
      .filter((birthday) => birthday.daysUntil >= 1 && birthday.daysUntil <= windowDays)
      .sort((left, right) => left.daysUntil - right.daysUntil || left.employeeId.localeCompare(right.employeeId));
    return { success: true, data };
  }
}
