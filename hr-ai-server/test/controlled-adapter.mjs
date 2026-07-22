import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const { MockHrDataSource } = require(join(root, "dist", "data", "mock-hr-data-source.js"));
const dataSource = new MockHrDataSource();
const correct = { subject: "controlled-test", companyId: "cmp-fixture-hr-001", permissions: ["hr:insights:read"] };
const wrong = { subject: "wrong-company-test", companyId: "cmp-wrong-test", permissions: ["hr:insights:read"] };

const count = dataSource.getEmployeeCount(correct);
const filtered = dataSource.filterEmployees(correct, { status: "on_leave", limit: 100 });
const departments = dataSource.getDepartmentMix(correct);
const quality = dataSource.getDataQualityFlags(correct);
const birthdays = dataSource.getUpcomingBirthdays(correct, 30);
const wrongCount = dataSource.getEmployeeCount(wrong);
const wrongEmployees = dataSource.filterEmployees(wrong, { limit: 100 });

assert.deepEqual(count, { success: true, data: { total: 16, active: 11, onLeave: 3, terminated: 2 } });
assert.ok(count.data.total > 0, "employee count must never be zero for the controlled fixture company");
assert.equal(filtered.success, true);
assert.deepEqual(filtered.data.employees.map((employee) => employee.employeeId), ["emp-003", "emp-008", "emp-015"]);
assert.deepEqual(filtered.data.pagination, { page: 1, limit: 100, totalMatching: 3, totalPages: 1 });
assert.equal(departments.success, true);
assert.deepEqual(quality.data, [
  { employeeId: "emp-005", flags: ["MISSING_DEPARTMENT"] },
  { employeeId: "emp-009", flags: ["MISSING_JOB_TITLE"] },
  { employeeId: "emp-013", flags: ["MISSING_EMPLOYEE_CODE"] },
  { employeeId: "emp-016", flags: ["MISSING_DEPARTMENT", "MISSING_JOB_TITLE", "MISSING_EMPLOYEE_CODE"] },
]);
assert.equal(birthdays.success, true);
assert.deepEqual(birthdays.data.map(({ employeeId, birthdayMonthDay, daysUntil }) => ({ employeeId, birthdayMonthDay, daysUntil })), [
  { employeeId: "emp-001", birthdayMonthDay: "07-19", daysUntil: 2 },
  { employeeId: "emp-002", birthdayMonthDay: "07-24", daysUntil: 7 },
  { employeeId: "emp-003", birthdayMonthDay: "07-25", daysUntil: 8 },
  { employeeId: "emp-004", birthdayMonthDay: "08-01", daysUntil: 15 },
  { employeeId: "emp-005", birthdayMonthDay: "08-16", daysUntil: 30 },
]);
assert.deepEqual(wrongCount, { success: true, data: { total: 0, active: 0, onLeave: 0, terminated: 0 } });
assert.deepEqual(wrongEmployees.data.employees, []);
assert.deepEqual(wrongEmployees.data.pagination, { page: 1, limit: 100, totalMatching: 0, totalPages: 1 });
const publicResults = { employeeCount: count.data, employeeFiltering: filtered.data, departmentMix: departments.data, dataQualityFlags: quality.data, upcomingBirthdays: birthdays.data };
const serialized = JSON.stringify(publicResults);
for (const forbidden of ["email", "@nexabloom", "dateOfBirth", "1994-", "companyId", "fixtureId", "rawRecord", "stack", "\\src\\", "/src/"]) {
  assert.equal(serialized.includes(forbidden), false, `Public tool result contains forbidden marker: ${forbidden}`);
}

const evidence = {
  suite: "controlled-employee-adapter-five-tools",
  generatedAt: new Date().toISOString(),
  referenceDate: "2026-07-17",
  companyScopeSource: "verified JWT context only",
  summary: { totalChecks: 8, passed: 8, failed: 0 },
  fiveToolResults: publicResults,
  companyIsolation: {
    correctCompany: { status: "PASS", employeeCount: 16 },
    wrongCompany: { status: "PASS", employeeCount: 0, employeesReturned: 0 },
  },
  privacy: { status: "PASS", emails: "not returned", birthYears: "not returned", rawRecords: "not returned" },
};
const evidenceDirectory = join(root, "evidence");
await mkdir(evidenceDirectory, { recursive: true });
await writeFile(join(evidenceDirectory, "controlled-adapter-results.json"), `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
console.table([
  { check: "Employee count 16/11/3/2", result: "PASS" },
  { check: "Employee filtering", result: "PASS" },
  { check: "Department mix", result: "PASS" },
  { check: "Data-quality flags", result: "PASS" },
  { check: "Upcoming birthdays", result: "PASS" },
  { check: "Correct-company access", result: "PASS" },
  { check: "Wrong-company isolation", result: "PASS" },
  { check: "Public-result privacy", result: "PASS" },
]);
