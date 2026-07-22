# HR AI architecture

```mermaid
flowchart LR
    UI["Separate HR React UI"] -->|"JWT + canonical chat request"| API["NestJS controller"]
    API --> AUTH["JWT permission and company scope"]
    AUTH --> SWITCH{"HR_AI_PROVIDER"}
    SWITCH -->|"mock"| MOCK["Existing mock orchestrator"]
    SWITCH -->|"local"| MODEL["ModelHrOrchestrator"]
    SWITCH -->|"live"| MODEL
    MODEL -->|"local"| LOCAL["DeterministicLocalModelClient"]
    MODEL -->|"live"| LIVE["OpenAI-compatible HTTP client"]
    MOCK --> TOOLS["Five read-only HR tools"]
    LOCAL --> VALIDATE["Strict decision validation and safety gate"]
    LIVE --> VALIDATE
    VALIDATE --> TOOLS
    TOOLS --> SCOPE["JWT-derived company filter"]
    SCOPE --> DATA["Fictional mock HR data"]
    DATA --> REPLY["Canonical plain reply"]
```

## Trust boundaries

1. The controller validates the canonical `message` and `language` fields.
2. The JWT guard verifies signature, issuer, audience, expiry, permission, and
   company claim before creating the internal request context.
3. Mock mode keeps the approved deterministic orchestrator unchanged.
4. Local and live modes use the same `ModelHrOrchestrator` interface.
5. The routing client sees only question and language, never company context or
   employee data.
6. Every proposed action is treated as untrusted. Exact action keys, approved
   tool names, argument names, types, and ranges are validated at runtime.
7. A deterministic preflight gate refuses write operations, restricted data,
   prompt injection, and cross-company requests before calling a model client.
8. The server executes tools with the authenticated company context and formats
   the final canonical reply. Raw model output and tool arguments are private.

## Provider behavior

- `mock` and `local` start and answer requests with an empty model API key.
- `live` requires a valid compatible endpoint, model name, and API key.
- `HR_USE_MOCK_DATA=true` remains mandatory in every mode for this phase.
- The real/live model swap does not change the controller, JWT guard, company
  scope, tool interface, data source, or frontend contract.
