import { z } from "zod";
import fixtureJson from "./hr_ai_fictional_dataset.json";
import type { EmployeeStatus } from "../contracts";

const SUPPORTED_SCHEMA_VERSION = "1.0.0";

const nonEmpty = z.string().trim().min(1);
const employeeSchema = z.object({
  employeeId: nonEmpty,
  companyId: nonEmpty,
  fullName: nonEmpty,
  email: z.string().trim().email(),
  department: z.union([nonEmpty, z.null()]),
  jobTitle: z.union([nonEmpty, z.null()]),
  employeeStatus: z.enum(["active", "on_leave", "terminated"]),
  tier: z.enum(["bronze", "silver", "gold", "platinum"]),
  gender: z.enum(["female", "male", "non_binary"]),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  maritalStatus: z.enum(["single", "married", "divorced"]),
  childCount: z.number().int().nonnegative(),
  employeeCode: z.union([nonEmpty, z.null()]),
});

const fixtureSchema = z.object({
  schemaVersion: nonEmpty,
  fixtureMeta: z.object({
    fixtureId: nonEmpty,
    referenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
    timezone: nonEmpty,
  }),
  company: z.object({ companyId: nonEmpty }),
  employees: z.array(z.unknown()).min(1),
});

export interface ControlledEmployee {
  employeeId: string;
  companyId: string;
  fullName: string;
  email: string;
  department: string | null;
  jobTitle: string | null;
  employeeStatus: EmployeeStatus;
  tier: "bronze" | "silver" | "gold" | "platinum";
  gender: "female" | "male" | "non_binary";
  dateOfBirth: string;
  maritalStatus: "single" | "married" | "divorced";
  childCount: number;
  employeeCode: string | null;
}

export type ControlledFixtureResult =
  | {
      ok: true;
      companyId: string;
      fixtureId: string;
      referenceDate: string;
      employees: ControlledEmployee[];
    }
  | { ok: false; error: "HR_DATA_UNAVAILABLE" };

/**
 * Person 2's controlled adapter, embedded as a build-time JSON asset.
 * It validates every record, enforces the fixture company, and exposes only a
 * static safe failure code. Parser details, paths, and raw records stay inside
 * the process and can never enter an API response.
 *
 * `sourceData` defaults to the build-time fixture asset. Tests may pass an
 * alternate in-memory object to verify rejection of malformed or empty
 * fixtures without touching the real dataset file.
 */
export function loadControlledFixture(sourceData: unknown = fixtureJson): ControlledFixtureResult {
  const fixtureResult = fixtureSchema.safeParse(sourceData);
  if (!fixtureResult.success || fixtureResult.data.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
    return { ok: false, error: "HR_DATA_UNAVAILABLE" };
  }

  const { company, employees: rawEmployees, fixtureMeta } = fixtureResult.data;
  const employees: ControlledEmployee[] = [];
  const seenIds = new Set<string>();

  for (const rawEmployee of rawEmployees) {
    const result = employeeSchema.safeParse(rawEmployee);
    if (!result.success) continue;
    const employee = result.data;
    const date = new Date(`${employee.dateOfBirth}T00:00:00Z`);
    if (
      employee.companyId !== company.companyId ||
      seenIds.has(employee.employeeId) ||
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== employee.dateOfBirth
    ) {
      continue;
    }
    seenIds.add(employee.employeeId);
    employees.push(employee);
  }

  if (employees.length !== rawEmployees.length || employees.length === 0) {
    return { ok: false, error: "HR_DATA_UNAVAILABLE" };
  }
  employees.sort((left, right) => left.employeeId.localeCompare(right.employeeId));
  return {
    ok: true,
    companyId: company.companyId,
    fixtureId: fixtureMeta.fixtureId,
    referenceDate: fixtureMeta.referenceDate,
    employees,
  };
}
