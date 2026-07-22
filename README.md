# HR AI controlled adapter backend submission

This source integrates Person 2's secured 16-record fictional employee adapter
into the approved merged NestJS HR AI backend. Company scope is taken only from
the verified JWT context. The public contract remains `{ success: true, reply }`.

## Included in the clean backend ZIP

- `hr-ai-server` - NestJS backend, adapter, five tools, and tests
- `contracts` - canonical HR chat contract source of truth
- `scripts` - canonical contract synchronization
- `CHANGED_FILES.md` - file-by-file integration inventory

The frontend is deliberately not duplicated in the backend submission.

## Controlled results

| Result | Value |
|---|---:|
| Total employees | 16 |
| Active | 11 |
| On leave | 3 |
| Terminated | 2 |

The five tools cover employee count, employee filtering, department mix,
data-quality flags, and upcoming birthdays. Birthday output is month/day only.

## Build and test

```powershell
cd hr-ai-server
npm.cmd install
npm.cmd test
```

Mock and local modes do not require a model API key. See `hr-ai-server/README.md`
for local startup and JWT generation.
