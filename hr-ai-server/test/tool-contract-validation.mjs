import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const { MockHrDataSource } = require(join(root, "dist", "data", "mock-hr-data-source.js"));
const { loadControlledFixture } = require(join(root, "dist", "data", "controlled-employee-adapter.js"));
const { validateModelDecision } = require(join(root, "dist", "ai", "model-hr-orchestrator.js"));

const dataSource = new MockHrDataSource();
const correct = { subject: "contract-test", companyId: "cmp-fixture-hr-001", permissions: ["hr:insights:read"] };

// ---------------------------------------------------------------------------
// 1. Exact totals must never be zero (fails loudly if the fixture ever breaks)
// ---------------------------------------------------------------------------
const baseline = dataSource.getEmployeeCount(correct);
assert.equal(baseline.success, true);
assert.ok(baseline.data.total > 0, "FATAL: employee count is zero, fixture failed to load");
assert.deepEqual(baseline.data, { total: 16, active: 11, onLeave: 3, terminated: 2 });

// ---------------------------------------------------------------------------
// 2. Pagination behavior
// ---------------------------------------------------------------------------
const page1 = dataSource.filterEmployees(correct, { limit: 5, page: 1 });
const page2 = dataSource.filterEmployees(correct, { limit: 5, page: 2 });
const page4 = dataSource.filterEmployees(correct, { limit: 5, page: 4 }); // beyond last page, must clamp not crash

assert.equal(page1.success, true);
assert.equal(page1.data.employees.length, 5);
assert.deepEqual(page1.data.pagination, { page: 1, limit: 5, totalMatching: 16, totalPages: 4 });

assert.equal(page2.data.employees.length, 5);
assert.notDeepEqual(
  page1.data.employees.map((e) => e.employeeId),
  page2.data.employees.map((e) => e.employeeId),
  "page 1 and page 2 must return disjoint employee sets",
);

assert.equal(page4.data.pagination.page, 4, "out-of-range page must clamp to the last valid page, not error");
assert.equal(page4.data.employees.length, 1, "last page holds the remainder (16 - 3*5 = 1)");

const zeroMatchPage = dataSource.filterEmployees(correct, { department: "Nonexistent Department", page: 1 });
assert.deepEqual(zeroMatchPage.data.pagination, { page: 1, limit: 25, totalMatching: 0, totalPages: 1 });
assert.deepEqual(zeroMatchPage.data.employees, []);

// ---------------------------------------------------------------------------
// 3. Invalid-input validation (status, department, page, limit) via the
//    strict model-decision validator used in front of every tool call
// ---------------------------------------------------------------------------
function isRejected(decisionInput) {
  return validateModelDecision(decisionInput) === undefined;
}

const invalidCases = [
  { name: "unknown status enum value", input: { action: "tool", toolName: "filterEmployees", arguments: { status: "on_vacation" } } },
  { name: "status wrong type", input: { action: "tool", toolName: "filterEmployees", arguments: { status: 123 } } },
  { name: "department too long", input: { action: "tool", toolName: "filterEmployees", arguments: { department: "x".repeat(101) } } },
  { name: "department empty string", input: { action: "tool", toolName: "filterEmployees", arguments: { department: "   " } } },
  { name: "page zero", input: { action: "tool", toolName: "filterEmployees", arguments: { page: 0 } } },
  { name: "page negative", input: { action: "tool", toolName: "filterEmployees", arguments: { page: -1 } } },
  { name: "page non-integer", input: { action: "tool", toolName: "filterEmployees", arguments: { page: 1.5 } } },
  { name: "page above max", input: { action: "tool", toolName: "filterEmployees", arguments: { page: 1001 } } },
  { name: "page wrong type", input: { action: "tool", toolName: "filterEmployees", arguments: { page: "2" } } },
  { name: "limit zero", input: { action: "tool", toolName: "filterEmployees", arguments: { limit: 0 } } },
  { name: "limit above max", input: { action: "tool", toolName: "filterEmployees", arguments: { limit: 101 } } },
  { name: "unexpected extra key", input: { action: "tool", toolName: "filterEmployees", arguments: { page: 1, sortBy: "salary" } } },
  { name: "unsupported birthday window", input: { action: "tool", toolName: "getUpcomingBirthdays", arguments: { daysAhead: 14 } } },
  { name: "unknown tool name", input: { action: "tool", toolName: "deleteEmployee", arguments: {} } },
];

for (const testCase of invalidCases) {
  assert.ok(isRejected(testCase.input), `Expected rejection for: ${testCase.name}`);
}

const validCases = [
  { action: "tool", toolName: "filterEmployees", arguments: { status: "active", department: "Engineering", limit: 10, page: 1 } },
  { action: "tool", toolName: "getUpcomingBirthdays", arguments: { daysAhead: 7 } },
  { action: "tool", toolName: "getUpcomingBirthdays", arguments: { daysAhead: 30 } },
];
for (const decision of validCases) {
  assert.ok(validateModelDecision(decision) !== undefined, `Expected acceptance for ${JSON.stringify(decision)}`);
}

// ---------------------------------------------------------------------------
// 4. Malformed-record handling (adapter-level, injected data, real file untouched)
// ---------------------------------------------------------------------------
const validFixtureBase = {
  schemaVersion: "1.0.0",
  fixtureMeta: { fixtureId: "test-fixture", referenceDate: "2026-07-17", timezone: "Asia/Dubai" },
  company: { companyId: "cmp-fixture-hr-001" },
};
const validRecord = {
  employeeId: "emp-001",
  companyId: "cmp-fixture-hr-001",
  fullName: "Test Person",
  email: "test.person@example.com",
  department: "Engineering",
  jobTitle: "Engineer",
  employeeStatus: "active",
  tier: "gold",
  gender: "female",
  dateOfBirth: "1994-07-19",
  maritalStatus: "married",
  childCount: 0,
  employeeCode: "TP-001",
};

const malformedScenarios = [
  { name: "empty employees array", data: { ...validFixtureBase, employees: [] } },
  { name: "duplicate employeeId", data: { ...validFixtureBase, employees: [validRecord, validRecord] } },
  { name: "wrong company on a record", data: { ...validFixtureBase, employees: [{ ...validRecord, companyId: "cmp-other-company" }] } },
  { name: "invalid status enum", data: { ...validFixtureBase, employees: [{ ...validRecord, employeeStatus: "on_vacation" }] } },
  { name: "invalid date format", data: { ...validFixtureBase, employees: [{ ...validRecord, dateOfBirth: "07-19-1994" }] } },
  { name: "impossible calendar date", data: { ...validFixtureBase, employees: [{ ...validRecord, dateOfBirth: "1994-02-30" }] } },
  { name: "missing required field (email)", data: { ...validFixtureBase, employees: [(() => { const { email, ...rest } = validRecord; return rest; })()] } },
  { name: "wrong schemaVersion", data: { ...validFixtureBase, schemaVersion: "9.9.9", employees: [validRecord] } },
  { name: "non-object fixture", data: "not a fixture" },
  { name: "null fixture", data: null },
];

for (const scenario of malformedScenarios) {
  const result = loadControlledFixture(scenario.data);
  assert.equal(result.ok, false, `Expected malformed scenario to be rejected: ${scenario.name}`);
  assert.deepEqual(result, { ok: false, error: "HR_DATA_UNAVAILABLE" }, `Expected only the safe static error code for: ${scenario.name}`);
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes("emp-001"), false, `Rejection for ${scenario.name} must not leak record data`);
  assert.equal(serialized.includes("cmp-"), false, `Rejection for ${scenario.name} must not leak company IDs`);
}

// A single good record still loads correctly (sanity check the injection path itself works)
const validInjected = loadControlledFixture({ ...validFixtureBase, employees: [validRecord] });
assert.equal(validInjected.ok, true);
assert.equal(validInjected.employees.length, 1);

// ---------------------------------------------------------------------------
// 5. Privacy: paginated employee results never leak restricted fields
// ---------------------------------------------------------------------------
const privacyCheck = dataSource.filterEmployees(correct, { limit: 100, page: 1 });
const serializedPrivacy = JSON.stringify(privacyCheck);
for (const forbidden of ["email", "@nexabloom", "dateOfBirth", "1994-", "companyId", "fixtureId", "childCount", "maritalStatus", "tier", "gender"]) {
  assert.equal(serializedPrivacy.includes(forbidden), false, `Paginated result leaks forbidden field: ${forbidden}`);
}

// ---------------------------------------------------------------------------
// 6. Wrong-company isolation with pagination arguments applied
// ---------------------------------------------------------------------------
const wrong = { subject: "wrong-company-test", companyId: "cmp-wrong-test", permissions: ["hr:insights:read"] };
const wrongPaged = dataSource.filterEmployees(wrong, { limit: 5, page: 2 });
assert.deepEqual(wrongPaged.data.employees, []);
assert.deepEqual(wrongPaged.data.pagination, { page: 1, limit: 5, totalMatching: 0, totalPages: 1 });

console.table([
  { check: "Exact totals never zero (16/11/3/2)", result: "PASS" },
  { check: "Pagination: page slicing, disjoint pages, clamping", result: "PASS" },
  { check: `Invalid-input rejection (${invalidCases.length} cases)`, result: "PASS" },
  { check: `Malformed-record rejection (${malformedScenarios.length} scenarios)`, result: "PASS" },
  { check: "Privacy on paginated results", result: "PASS" },
  { check: "Wrong-company isolation with pagination", result: "PASS" },
]);
console.log("Tool contract validation suite: all checks passed.");