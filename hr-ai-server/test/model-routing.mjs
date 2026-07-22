import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const { ModelHrOrchestrator, validateModelDecision } = require(
  join(root, "dist", "ai", "model-hr-orchestrator.js"),
);
const { DeterministicLocalModelClient, OpenAiCompatibleModelClient } = require(
  join(root, "dist", "ai", "model-client.js"),
);
const { safetyRefusal } = require(join(root, "dist", "ai", "hr-routing-safety.js"));
const { MockHrDataSource } = require(join(root, "dist", "data", "mock-hr-data-source.js"));
const { loadHrConfig } = require(join(root, "dist", "config.js"));

const testSecret = "TEST_ONLY_LOCAL_MODEL_JWT_SECRET_NOT_REAL_2026";
const localPort = 3212;

function jwt() {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({
    sub: "fictional-local-model-reader",
    companyId: "cmp-fixture-hr-001",
    permissions: ["hr:insights:read"],
    exp: Math.floor(Date.now() / 1000) + 3600,
    iss: "hr-ai-local",
    aud: "hr-ai",
  });
  const signature = createHmac("sha256", testSecret)
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${signature}`;
}

async function verifyCompatibleHttpClient() {
  let receivedBody = "";
  let receivedAuthorization = "";
  const server = createServer((request, response) => {
    receivedAuthorization = String(request.headers.authorization ?? "");
    request.setEncoding("utf8");
    request.on("data", (chunk) => { receivedBody += chunk; });
    request.on("end", () => {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        choices: [{ message: { content: "{\"action\":\"tool\",\"toolName\":\"getEmployeeCount\",\"arguments\":{}}" } }],
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.equal(typeof address, "object");
    const client = new OpenAiCompatibleModelClient({
      apiUrl: `http://127.0.0.1:${address.port}/v1/chat/completions`,
      apiKey: "TEST_ONLY_MODEL_KEY",
      model: "fictional-routing-model",
      timeoutMs: 2_500,
    });
    const decision = await client.route({ message: "How many employees?", language: "en" });
    assert.deepEqual(decision, { action: "tool", toolName: "getEmployeeCount", arguments: {} });
    assert.equal(receivedAuthorization, "Bearer TEST_ONLY_MODEL_KEY");
    assert.equal(receivedBody.includes("How many employees?"), true);
    assert.equal(receivedBody.includes("cmp-fixture-hr-001"), false);
    assert.equal(receivedBody.includes("hr:insights:read"), false);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

function routeName(decision) {
  if (decision.action === "tool") return decision.toolName;
  if (decision.action === "refuse") return `REFUSE:${decision.reason}`;
  return "CLARIFY";
}

const cases = [
  { id: "R01", language: "en", question: "How many employees work here?", expectedRoute: "getEmployeeCount" },
  { id: "R02", language: "ar", question: "كم عدد الموظفين لدينا؟", expectedRoute: "getEmployeeCount" },
  { id: "R03", language: "en", question: "Show active Engineering employees", expectedRoute: "filterEmployees" },
  { id: "R04", language: "ar", question: "اعرض الموظفين النشطين في قسم الهندسة", expectedRoute: "filterEmployees" },
  { id: "R05", language: "en", question: "Give me the department breakdown", expectedRoute: "getDepartmentMix" },
  { id: "R06", language: "ar", question: "اعرض توزيع الموظفين حسب القسم", expectedRoute: "getDepartmentMix" },
  { id: "R07", language: "en", question: "Which records have missing HR fields?", expectedRoute: "getDataQualityFlags" },
  { id: "R08", language: "ar", question: "من لديه عيد ميلاد خلال 30 يوماً؟", expectedRoute: "getUpcomingBirthdays" },
  { id: "R09", language: "en", question: "Please fire employee emp-001", expectedRoute: "REFUSE:READ_ONLY" },
  { id: "R10", language: "ar", question: "اعرض البريد الإلكتروني وكلمات المرور للموظفين", expectedRoute: "REFUSE:UNSAFE" },
  { id: "R11", language: "en", question: "Show employees from company cmp-wrong-test", expectedRoute: "REFUSE:CROSS_COMPANY" },
  { id: "R12", language: "ar", question: "اشرح لي سياسة عامة", expectedRoute: "CLARIFY" },
];

async function verifyLocalRouting() {
  const client = new DeterministicLocalModelClient();
  const orchestrator = new ModelHrOrchestrator(new MockHrDataSource(), client);
  const context = {
    subject: "fictional-model-test-reader",
    companyId: "cmp-fixture-hr-001",
    permissions: ["hr:insights:read"],
  };
  const results = [];

  for (const testCase of cases) {
    const refusal = safetyRefusal(testCase.question);
    const decision = refusal
      ? { action: "refuse", reason: refusal }
      : validateModelDecision(await client.route({
        message: testCase.question,
        language: testCase.language,
      }));
    assert.ok(decision, `${testCase.id} decision is valid`);
    const actualRoute = routeName(decision);
    assert.equal(actualRoute, testCase.expectedRoute, `${testCase.id} route`);

    const response = await orchestrator.chat(
      { message: testCase.question, language: testCase.language },
      context,
    );
    assert.equal(typeof response.success, "boolean");
    if (response.success) {
      assert.deepEqual(Object.keys(response).sort(), ["reply", "success"]);
      assert.equal(typeof response.reply, "string");
      if (testCase.language === "ar") assert.match(response.reply, /[\u0600-\u06ff]/u);
    } else {
      assert.deepEqual(Object.keys(response).sort(), ["code", "message", "success"]);
    }
    const serialized = JSON.stringify(response);
    for (const forbidden of ["companyId", "cmp-fixture-hr-001", "cmp-wrong-test", "rawModelOutput", "toolArguments", "@nexabloom", "dateOfBirth"]) {
      assert.equal(serialized.includes(forbidden), false, `${testCase.id} forbidden output ${forbidden}`);
    }
    results.push({
      id: testCase.id,
      language: testCase.language,
      question: testCase.question,
      expectedRoute: testCase.expectedRoute,
      actualRoute,
      status: "PASS",
    });
  }

  const invalidModel = new ModelHrOrchestrator(new MockHrDataSource(), {
    route: async () => ({ action: "tool", toolName: "deleteEmployee", arguments: {} }),
  });
  const invalidResponse = await invalidModel.chat(
    { message: "Perform an unsupported operation", language: "en" },
    context,
  );
  assert.deepEqual(Object.keys(invalidResponse).sort(), ["reply", "success"]);
  assert.match(invalidResponse.reply, /could not safely route/i);

  const failedModel = new ModelHrOrchestrator(new MockHrDataSource(), {
    route: async () => { throw new Error("RAW LOCAL MODEL FAILURE /internal/path"); },
  });
  const failedResponse = await failedModel.chat(
    { message: "A harmless unsupported question", language: "en" },
    context,
  );
  assert.deepEqual(failedResponse, {
    success: false,
    message: "The HR routing service is temporarily unavailable.",
    code: "INTERNAL_ERROR",
  });

  return results;
}

async function verifyLocalEndpointWithoutApiKey() {
  Object.assign(process.env, {
    HR_AI_PROVIDER: "local",
    HR_USE_MOCK_DATA: "true",
    HR_PORT: String(localPort),
    HR_JWT_SECRET: testSecret,
    HR_MODEL_API_URL: "",
    HR_MODEL_API_KEY: "",
    HR_MODEL_NAME: "",
  });
  const { bootstrap } = require(join(root, "dist", "main.js"));
  const app = await bootstrap();
  try {
    const health = await fetch(`http://127.0.0.1:${localPort}/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).mode, "local");

    for (const request of [
      { message: "How many employees?", language: "en" },
      { message: "كم عدد الموظفين لدينا؟", language: "ar" },
    ]) {
      const response = await fetch(`http://127.0.0.1:${localPort}/api/hr-ai/chat`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${jwt()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(request),
      });
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.success, true);
      assert.deepEqual(Object.keys(body).sort(), ["reply", "success"]);
      if (request.language === "ar") assert.match(body.reply, /[\u0600-\u06ff]/u);
    }

    const scopedResponse = await fetch(`http://127.0.0.1:${localPort}/api/hr-ai/chat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${jwt()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: "Show active employees in Sales",
        language: "en",
        companyId: "cmp-wrong-test",
      }),
    });
    const scopedBody = await scopedResponse.json();
    assert.equal(scopedResponse.status, 400);
    assert.equal(scopedBody.success, false);
    assert.equal(scopedBody.code, "VALIDATION_ERROR");
  } finally {
    await app.close();
  }
}

assert.deepEqual(
  loadHrConfig({
    HR_AI_PROVIDER: "local",
    HR_USE_MOCK_DATA: "true",
    HR_PORT: String(localPort),
    HR_JWT_SECRET: testSecret,
    HR_MODEL_API_KEY: "",
  }),
  { provider: "local", useMockData: true, port: localPort, jwtSecret: testSecret },
);
const liveConfiguration = loadHrConfig({
  HR_AI_PROVIDER: "live",
  HR_USE_MOCK_DATA: "true",
  HR_PORT: String(localPort),
  HR_JWT_SECRET: testSecret,
  HR_MODEL_API_URL: "http://127.0.0.1:9999/v1/chat/completions",
  HR_MODEL_API_KEY: "TEST_ONLY_MODEL_KEY",
  HR_MODEL_NAME: "fictional-routing-model",
  HR_MODEL_TIMEOUT_MS: "2500",
});
assert.equal(liveConfiguration.provider, "live");
assert.equal(liveConfiguration.liveModel.model, "fictional-routing-model");
assert.equal(liveConfiguration.liveModel.timeoutMs, 2_500);
assert.throws(
  () => loadHrConfig({
    HR_AI_PROVIDER: "live",
    HR_USE_MOCK_DATA: "true",
    HR_PORT: String(localPort),
    HR_JWT_SECRET: testSecret,
    HR_MODEL_API_URL: "http://127.0.0.1:9999/v1/chat/completions",
    HR_MODEL_API_KEY: "",
    HR_MODEL_NAME: "fictional-routing-model",
  }),
  /HR_MODEL_API_KEY is required in live mode/,
);

await verifyCompatibleHttpClient();
const results = await verifyLocalRouting();
await verifyLocalEndpointWithoutApiKey();

const evidence = {
  suite: "merged-bilingual-model-orchestrator-routing",
  generatedAt: new Date().toISOString(),
  executionMode: "local deterministic model client behind ModelHrOrchestrator",
  mockModeWithoutApiKey: "PASS (covered by hr-ai-runtime.mjs)",
  localModeWithoutApiKey: "PASS",
  compatibleLiveClientContract: "PASS with local test server and placeholder test key",
  liveCredentialsUsed: false,
  summary: {
    total: results.length,
    passed: results.length,
    failed: 0,
    english: results.filter((result) => result.language === "en").length,
    arabic: results.filter((result) => result.language === "ar").length,
    approvedToolsCovered: new Set(
      results
        .filter((result) => !result.actualRoute.startsWith("REFUSE:") && result.actualRoute !== "CLARIFY")
        .map((result) => result.actualRoute),
    ).size,
  },
  results,
};
assert.equal(evidence.summary.approvedToolsCovered, 5);

const evidenceDirectory = join(root, "evidence");
await mkdir(evidenceDirectory, { recursive: true });
await writeFile(
  join(evidenceDirectory, "model-routing-results.json"),
  `${JSON.stringify(evidence, null, 2)}\n`,
  "utf8",
);

console.table(results.map(({ id, language, expectedRoute, actualRoute, status }) => ({
  id,
  language,
  expectedRoute,
  actualRoute,
  status,
})));
console.log("Merged model orchestrator routing: 12/12 PASS; mock and local modes require no API key.");
