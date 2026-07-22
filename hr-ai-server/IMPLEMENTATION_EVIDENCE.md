# HR AI implementation evidence

| Requirement | Implementation | Verification |
| --- | --- | --- |
| Separate NestJS module | Independent `hr-ai-server` package; Mother AI files unchanged | TypeScript build passes |
| Company scope | Verified JWT claim becomes internal `HrRequestContext` | Cross-company tests pass |
| User cannot control `companyId` | Unknown body fields are ignored; verified JWT remains the only scope source | Injection test returns authenticated company's data |
| Five read-only tools | Exact required tool names in `HrDataSource` | All five endpoint tests pass |
| Input validation | Missing, wrong type, empty, whitespace, oversized and malformed cases | Runtime tests pass |
| Canonical responses | Plain `{ success, reply }` success or safe `{ success, message, code }` error | Strict-key and parser tests pass |
| English/Arabic behavior | Required language selects replies and safe messages | English and Arabic tests pass |
| Runtime safety | 16 KB JSON, 15-second timeout, HR UI CORS allowlist | Runtime tests pass |
| Safe failures | Generic error; no raw tool error, path, scope or secret | Forced-failure test passes |
| Fictional data | 12 invented records split across two invented companies | Isolation check passes |
| Read-only boundary | Write intents refused before tool selection | Refusal test passes |
| Provider configuration | `mock`, `local`, and `live` are explicit validated modes | Configuration tests pass |
| No-key operation | Mock and deterministic local modes ignore an empty model API key | Both live local endpoints answer successfully |
| Model orchestration | Local and live clients share `ModelHrOrchestrator` | Routing suite passes |
| Untrusted model output | Exact action/tool/argument validation before execution | Invalid-action tests pass safely |
| Canonical model replies | Model path returns only canonical reply/error keys | Strict-key assertions pass |

Run all checks with `npm.cmd test` from `hr-ai-server`.

The workspace-level live suite in `tests/contract-validation.mjs` also verifies
the approved 15-case contract matrix through the running endpoint and actual
frontend response parser.

Run `npm.cmd test` to include the 12-case bilingual model-routing suite and the
local-mode no-key endpoint test.
