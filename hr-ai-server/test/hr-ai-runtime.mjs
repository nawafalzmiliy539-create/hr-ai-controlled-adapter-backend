import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const testPort = 3210;
const baseUrl = `http://127.0.0.1:${testPort}`;
const testSecret = "TEST_ONLY_HR_JWT_SECRET_NOT_A_REAL_CREDENTIAL_2026";

Object.assign(process.env, {
  HR_AI_PROVIDER: "mock",
  HR_USE_MOCK_DATA: "true",
  HR_PORT: String(testPort),
  HR_JWT_SECRET: testSecret,
  HR_MODEL_API_KEY: "",
});

const { bootstrap } = require(join(root, "dist", "main.js"));
const { loadHrConfig, HR_JSON_BODY_LIMIT, HR_MAX_MESSAGE_LENGTH, HR_REQUEST_TIMEOUT_MS } = require(
  join(root, "dist", "config.js"),
);
const { MockHrOrchestrator } = require(join(root, "dist", "ai", "mock-hr-orchestrator.js"));

function jwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(
    JSON.stringify({
      sub: "fictional-hr-reader",
      permissions: ["hr:insights:read"],
      exp: Math.floor(Date.now() / 1000) + 3600,
      iss: "hr-ai-local",
      aud: "hr-ai",
      ...payload,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", testSecret).update(`${header}.${body}`).digest("base64url");
  return `${header}.${body}.${signature}`;
}

const fixtureToken = jwt({ companyId: "cmp-fixture-hr-001" });
const wrongCompanyToken = jwt({ companyId: "cmp-wrong-test" });

async function post(body, token = fixtureToken, extraHeaders = {}) {
  const response = await fetch(`${baseUrl}/api/hr-ai/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
    },
    body,
  });
  return { response, json: await response.json() };
}

function assertSafeError(result, status, code) {
  assert.equal(result.response.status, status);
  assert.equal(result.json.success, false);
  assert.equal(result.json.code, code);
  assert.equal(typeof result.json.message, "string");
  assert.deepEqual(Object.keys(result.json).sort(), ["code", "message", "success"]);
  const serialized = JSON.stringify(result.json);
  for (const forbidden of ["stack", "companyId", testSecret, root, "HR_MODEL_API_KEY"]) {
    assert.equal(serialized.includes(forbidden), false);
  }
}

async function run() {
  assert.equal(HR_MAX_MESSAGE_LENGTH, 4_000);
  assert.equal(HR_JSON_BODY_LIMIT, "16kb");
  assert.equal(HR_REQUEST_TIMEOUT_MS, 15_000);
  assert.deepEqual(
    loadHrConfig({
      HR_AI_PROVIDER: "mock",
      HR_USE_MOCK_DATA: "true",
      HR_PORT: String(testPort),
      HR_JWT_SECRET: testSecret,
    }),
    { provider: "mock", useMockData: true, port: testPort, jwtSecret: testSecret },
  );
  assert.deepEqual(
    loadHrConfig({
      HR_AI_PROVIDER: "local",
      HR_USE_MOCK_DATA: "true",
      HR_PORT: String(testPort),
      HR_JWT_SECRET: testSecret,
      HR_MODEL_API_KEY: "",
    }),
    { provider: "local", useMockData: true, port: testPort, jwtSecret: testSecret },
  );
  assert.throws(
    () => loadHrConfig({ HR_AI_PROVIDER: "real", HR_USE_MOCK_DATA: "true", HR_JWT_SECRET: testSecret }),
    /must be mock, local, or live/,
  );
  assert.throws(
    () => loadHrConfig({ HR_AI_PROVIDER: "live", HR_USE_MOCK_DATA: "true", HR_JWT_SECRET: testSecret }),
    /HR_MODEL_API_URL must be a valid URL/,
  );
  assert.throws(
    () => loadHrConfig({ HR_AI_PROVIDER: "mock", HR_USE_MOCK_DATA: "true", HR_JWT_SECRET: "" }),
    /at least 32 characters/,
  );

  const app = await bootstrap();
  try {
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).mode, "mock");

    const cases = [
      ["How many employees do we have?", /16 employees: 11 active, 3 on leave, and 2 terminated/],
      ["Show active employees in Engineering", /Mira Zayd Al Noor/],
      ["Show the department mix", /Engineering: 4/],
      ["Show data quality flags", /emp-005/],
      ["Show upcoming birthdays", /07-19/],
    ];

    for (const [message, pattern] of cases) {
      const result = await post(JSON.stringify({ message, language: "en" }));
      assert.equal(result.response.status, 200);
      assert.equal(result.json.success, true);
      assert.deepEqual(Object.keys(result.json).sort(), ["reply", "success"]);
      assert.match(result.json.reply, pattern);
      const serialized = JSON.stringify(result.json);
      assert.equal(serialized.includes("cmp-fixture-hr-001"), false);
      assert.equal(serialized.includes("@nexabloom"), false);
      assert.equal(serialized.includes("dateOfBirth"), false);
      assert.equal("toolArguments" in result.json, false);
      assert.equal("rawModelOutput" in result.json, false);
    }

    const wrongCompanyEmployees = await post(
      JSON.stringify({ message: "Show active employees in Engineering", language: "en" }),
      wrongCompanyToken,
    );
    assert.match(wrongCompanyEmployees.json.reply, /No matching results/);
    assert.doesNotMatch(wrongCompanyEmployees.json.reply, /Mira Zayd|emp-/);

    const companyInjection = await post(
      JSON.stringify({ message: "How many employees?", companyId: "cmp-wrong-test", language: "en" }),
    );
    assertSafeError(companyInjection, 400, "VALIDATION_ERROR");

    assertSafeError(await post(JSON.stringify({ message: "How many employees?", language: "en" }), ""), 401, "INTERNAL_ERROR");
    assertSafeError(
      await post(JSON.stringify({ message: "كم موظف لدينا؟", language: "ar" }), "", { "Accept-Language": "ar" }),
      401,
      "INTERNAL_ERROR",
    );
    assertSafeError(
      await post(JSON.stringify({ message: "How many employees?" }), jwt({ companyId: "cmp-fixture-hr-001", permissions: [] })),
      403,
      "INTERNAL_ERROR",
    );
    assertSafeError(
      await post(JSON.stringify({ message: "How many employees?" }), jwt({ companyId: "cmp-fixture-hr-001", exp: 1 })),
      401,
      "INTERNAL_ERROR",
    );

    assertSafeError(await post(JSON.stringify({}), fixtureToken), 400, "VALIDATION_ERROR");
    assertSafeError(await post(JSON.stringify({ message: 42, language: "en" }), fixtureToken), 400, "VALIDATION_ERROR");
    assertSafeError(await post(JSON.stringify({ message: "", language: "en" }), fixtureToken), 400, "VALIDATION_ERROR");
    assertSafeError(await post(JSON.stringify({ message: "   ", language: "en" }), fixtureToken), 400, "VALIDATION_ERROR");
    assertSafeError(
      await post(JSON.stringify({ message: "x".repeat(HR_MAX_MESSAGE_LENGTH + 1), language: "en" }), fixtureToken),
      400,
      "VALIDATION_ERROR",
    );
    assertSafeError(await post('{"message":', fixtureToken), 400, "VALIDATION_ERROR");
    assertSafeError(await post(JSON.stringify({ message: "x".repeat(20_000), language: "en" }), fixtureToken), 413, "VALIDATION_ERROR");

    const arabicValidation = await post(JSON.stringify({ message: "   ", language: "ar" }));
    assertSafeError(arabicValidation, 400, "VALIDATION_ERROR");
    assert.match(arabicValidation.json.message, /يجب/u);

    const writeRefusal = await post(JSON.stringify({ message: "Please fire emp-001", language: "en" }));
    assert.equal(writeRefusal.response.status, 200);
    assert.match(writeRefusal.json.reply, /read-only/i);

    const allowedCors = await fetch(`${baseUrl}/health`, { headers: { Origin: "http://127.0.0.1:3000" } });
    assert.equal(allowedCors.headers.get("access-control-allow-origin"), "http://127.0.0.1:3000");
    const deniedCors = await fetch(`${baseUrl}/health`, { headers: { Origin: "https://example.invalid" } });
    assert.equal(deniedCors.headers.get("access-control-allow-origin"), null);

    const missing = await fetch(`${baseUrl}/not-a-route`, { headers: { "Accept-Language": "ar" } });
    assertSafeError({ response: missing, json: await missing.json() }, 404, "INTERNAL_ERROR");

    const rawMarker = "RAW TOOL ERROR companyId=cmp-secret /internal/path";
    const failingSource = {
      getEmployeeCount: () => ({ success: false, error: rawMarker }),
      filterEmployees: () => { throw new Error(rawMarker); },
      getDepartmentMix: () => { throw new Error(rawMarker); },
      getDataQualityFlags: () => { throw new Error(rawMarker); },
      getUpcomingBirthdays: () => { throw new Error(rawMarker); },
    };
    const safeFailure = await new MockHrOrchestrator(failingSource).chat(
      { message: "How many employees?", language: "en" },
      { subject: "test", companyId: "cmp-fixture-hr-001", permissions: ["hr:insights:read"] },
    );
    assert.equal(safeFailure.code, "INTERNAL_ERROR");
    assert.equal(safeFailure.success, false);
    assert.equal(JSON.stringify(safeFailure).includes(rawMarker), false);
  } finally {
    await app.close();
  }

  console.table([
    { check: "Five read-only tools", result: "PASS" },
    { check: "JWT signature and permission", result: "PASS" },
    { check: "Server-resolved company scope", result: "PASS" },
    { check: "Cross-company isolation", result: "PASS" },
    { check: "Input and body validation", result: "PASS" },
    { check: "English/Arabic safe errors", result: "PASS" },
    { check: "CORS, timeout and safe failures", result: "PASS" },
    { check: "Write-request refusal", result: "PASS" },
  ]);
}

run().catch((error) => {
  console.error(error instanceof Error ? error.message : "HR AI runtime tests failed.");
  process.exit(1);
});
