# Changed files - controlled employee adapter integration

This inventory compares this submission with `HR_AI_Orchestrator_Merged_Source.zip`.

## Added

| File | Purpose |
|---|---|
| `hr-ai-server/src/data/controlled-employee-adapter.ts` | Runtime-validates Person 2's controlled employee fixture and returns only a static safe failure code. |
| `hr-ai-server/src/data/hr_ai_fictional_dataset.json` | Person 2's fictional 16-record controlled fixture. |
| `hr-ai-server/test/controlled-adapter.mjs` | Verifies all five structured tool results, exact counts, company isolation, and output privacy. |

## Modified

| File | Change |
|---|---|
| `hr-ai-server/src/contracts.ts` | Replaces active/inactive with active/on_leave/terminated and adds privacy-safe employee, quality, and birthday result types. |
| `hr-ai-server/src/data/mock-hr-data-source.ts` | Connects the controlled adapter behind the existing `HrDataSource`; scope comes only from `HrRequestContext`. |
| `hr-ai-server/src/ai/mock-hr-orchestrator.ts` | Routes the five mock tools using the new statuses and shared safe formatter. |
| `hr-ai-server/src/ai/model-client.ts` | Updates deterministic/live routing contracts for the new statuses, departments, and 7/30-day birthday windows. |
| `hr-ai-server/src/ai/model-hr-orchestrator.ts` | Strictly validates new status and birthday tool arguments while rejecting extra/model-supplied fields. |
| `hr-ai-server/src/ai/hr-tool-executor.ts` | Formats the exact status totals and privacy-safe tool replies in English and Arabic. |
| `hr-ai-server/src/hr-ai.controller.ts` | Rejects any request-body `companyId` with a safe validation error. |
| `hr-ai-server/package.json` | Adds pinned Zod validation and the controlled-adapter test to the full suite. |
| `hr-ai-server/package-lock.json` | Locks the Zod dependency. |
| `hr-ai-server/test/check-isolation.mjs` | Verifies the fictional one-company fixture and exact 11/3/2 status split. |
| `hr-ai-server/test/hr-ai-runtime.mjs` | Verifies five live endpoint routes, correct/wrong company scope, injection rejection, and privacy. |
| `hr-ai-server/test/model-routing.mjs` | Updates bilingual model routes and body-injection expectations for the controlled adapter. |
| `hr-ai-server/scripts/create-local-jwt.mjs` | Generates local tokens for the controlled correct/wrong test companies. |
| `hr-ai-server/README.md` | Documents the controlled fixture, privacy boundary, and local test company. |
| `scripts/sync-canonical-contract.mjs` | Keeps backend-only builds valid while still syncing the frontend when it is present. |
| `tests/contract-validation.mjs` | Runs the approved 15 cases with the controlled fixture company in the full merged workspace. |
| `README.md` | Updates the submission overview. |

## Removed

| File | Reason |
|---|---|
| `hr-ai-server/src/data/employees.mock.json` | Replaced by Person 2's final controlled 16-record fixture. |

## Deliberately preserved

- Canonical public request and response contract, including `{ success: true, reply }`
- Verified HS256 JWT authentication and `hr:insights:read` permission
- Server-created company context and five approved read-only tool names
- Mock and deterministic local model modes without an API key
- Future live compatible-client configuration
