import { access, copyFile, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const source = join(root, "contracts", "canonical-hr-contracts.ts");
const targets = [join(root, "hr-ai-server", "src", "canonical-hr-contracts.ts")];
try {
  await access(join(root, "hr-ai-chat", "app"));
  targets.push(join(root, "hr-ai-chat", "app", "canonical-hr-contracts.ts"));
} catch {
  // The clean backend-only submission intentionally omits the frontend.
}

const canonical = await readFile(source, "utf8");
for (const target of targets) {
  await mkdir(dirname(target), { recursive: true });
  await copyFile(source, target);
  const copied = await readFile(target, "utf8");
  if (copied !== canonical) {
    throw new Error(`Canonical contract sync failed for ${target}`);
  }
}

console.log("Canonical HR chat contract synchronized.");
