import { createHmac } from "node:crypto";

const companyId = process.argv[2];
const allowedCompanies = new Set(["cmp-fixture-hr-001", "cmp-wrong-test"]);
const secret = process.env.HR_JWT_SECRET ?? "";

if (!allowedCompanies.has(companyId)) {
  console.error("Use one fictional test company: cmp-fixture-hr-001 or cmp-wrong-test.");
  process.exit(1);
}
if (secret.length < 32) {
  console.error("Set HR_JWT_SECRET to a local value containing at least 32 characters first.");
  process.exit(1);
}

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const header = encode({ alg: "HS256", typ: "JWT" });
const payload = encode({
  sub: "local-fictional-hr-reader",
  companyId,
  permissions: ["hr:insights:read"],
  exp: Math.floor(Date.now() / 1000) + 3600,
  iss: "hr-ai-local",
  aud: "hr-ai",
});
const signature = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
console.log(`${header}.${payload}.${signature}`);
