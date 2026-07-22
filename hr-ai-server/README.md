# Standalone company-scoped HR AI server

This independent NestJS backend combines the approved HR chat contract with a
replaceable model-orchestrator path. It does not import or expose Mother AI
data, tools, or configuration.

## Preserved boundaries

- Verified HS256 JWT authentication and `hr:insights:read` permission
- Server-derived company scope; request fields cannot select another company
- Five approved read-only HR tools using Person 2's controlled fictional adapter
- Canonical `{ message, language }` requests
- Plain `{ success: true, reply }` successes and safe canonical errors
- English and Arabic replies without tool arguments or raw model output

## Provider modes

| Mode | Behavior | Model key required |
|---|---|---|
| `mock` | Existing mock orchestrator routes directly to the five tools | No |
| `local` | `ModelHrOrchestrator` uses `DeterministicLocalModelClient` | No |
| `live` | `ModelHrOrchestrator` uses an OpenAI-compatible HTTP client | Yes |

The controlled fixture contains 16 employees: 11 active, 3 on leave, and 2
terminated. The adapter validates every record at runtime. Tool outputs never
include email addresses, full birth dates, raw records, company identifiers,
file paths, or internal errors.

The model is only a routing component. It receives question and language, then
returns a proposed action. The server validates the action, applies safety
rules, executes the approved tool with the JWT-derived company context, and
formats the final reply itself. The model never receives the JWT, company ID,
tool result, or employee data.

## Endpoints

- `GET /health` - reports service status and active provider mode
- `POST /api/hr-ai/chat` - authenticated company-scoped HR chat

```json
{
  "message": "Show the department mix",
  "language": "en"
}
```

## Start in mock or local mode

These PowerShell 5.1-compatible commands create a temporary JWT signing secret
outside the project. No model API key is needed.

```powershell
cd C:\path\to\hr-ai-standalone\hr-ai-server
npm.cmd install
$env:HR_AI_PROVIDER = "local" # change to "mock" for the original router
$env:HR_USE_MOCK_DATA = "true"
$env:HR_PORT = "3200"
$env:HR_MODEL_API_KEY = ""
$secretBytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($secretBytes)
$rng.Dispose()
$env:HR_JWT_SECRET = [System.Convert]::ToBase64String($secretBytes)
$secretPath = Join-Path $env:TEMP "hr-ai-local-jwt-secret.txt"
$env:HR_JWT_SECRET | Set-Content -NoNewline -Encoding ASCII $secretPath
npm.cmd run build
npm.cmd start
```

In another PowerShell window, generate a one-hour token for the controlled
fictional company:

```powershell
cd C:\path\to\hr-ai-standalone\hr-ai-server
$secretPath = Join-Path $env:TEMP "hr-ai-local-jwt-secret.txt"
$env:HR_JWT_SECRET = (Get-Content -Raw $secretPath).Trim()
node scripts/create-local-jwt.mjs cmp-fixture-hr-001
```

Put the printed token in the frontend's local `.env.local` file. Never commit
that file. Stop the server with `Ctrl+C` and delete the temporary signing value
when testing is complete:

```powershell
Remove-Item (Join-Path $env:TEMP "hr-ai-local-jwt-secret.txt") -Force
```

## Future live mode

Live mode is intentionally inactive unless all required values are supplied:

```dotenv
HR_AI_PROVIDER=live
HR_MODEL_API_URL=https://your-compatible-service.example/v1/chat/completions
HR_MODEL_API_KEY=
HR_MODEL_NAME=your-routing-model
HR_MODEL_TIMEOUT_MS=10000
```

Missing live configuration fails with a controlled message and never prints
the key. HTTP is allowed only for localhost test endpoints; remote endpoints
must use HTTPS.

## Verify

```powershell
npm.cmd test
```

The suite covers controlled adapter validation, JWT and company isolation,
all five tools, the exact 16/11/3/2 counts, canonical responses, English and Arabic routing,
model-decision validation, local-mode startup without a key, and the compatible
live-client request contract without using real credentials.
