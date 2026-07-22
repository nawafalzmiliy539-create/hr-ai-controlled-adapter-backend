import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const sourceRoot = join(root, "src");
const forbidden = [
  /mongodb(?:\+srv)?:\/\//iu,
  /postgres(?:ql)?:\/\//iu,
  /mysql:\/\//iu,
  /https?:\/\/(?!127\.0\.0\.1|localhost)/iu,
  /sk-[a-z0-9_-]{16,}/iu,
  /BEGIN (?:RSA |EC )?PRIVATE KEY/u,
];

async function files(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return (await Promise.all(entries.map((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  }))).flat();
}

for (const path of await files(sourceRoot)) {
  if (![".ts", ".json"].includes(extname(path))) continue;
  const content = await readFile(path, "utf8");
  for (const pattern of forbidden) assert.equal(pattern.test(content), false, `Forbidden live indicator in ${path}`);
}

const fixture = JSON.parse(await readFile(join(sourceRoot, "data", "hr_ai_fictional_dataset.json"), "utf8"));
assert.equal(fixture.fixtureMeta.allDataIsFictional, true);
assert.equal(fixture.employees.length, 16);
assert.deepEqual([...new Set(fixture.employees.map((employee) => employee.companyId))], ["cmp-fixture-hr-001"]);
assert.deepEqual(
  Object.fromEntries(["active", "on_leave", "terminated"].map((status) => [
    status,
    fixture.employees.filter((employee) => employee.employeeStatus === status).length,
  ])),
  { active: 11, on_leave: 3, terminated: 2 },
);
console.log("Controlled adapter isolation check passed: fictional 16-record fixture, 11/3/2 statuses, no live connection indicators.");
