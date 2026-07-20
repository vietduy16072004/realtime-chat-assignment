# Testing and validation

This is the canonical reviewer test guide. Commands are read-only with respect to source unless a tool explicitly reports otherwise. Tests that change application data are clearly marked.

## Test strategy

Domain/Application tests protect business rules, Integration tests protect persistence/API/MCP contracts, client tests protect state and presentation behavior, and builds protect platform compilation. Local smoke tests verify process wiring without replacing automated coverage. Manual two-account scenarios validate the realtime experience across transport and UI boundaries.

## Validated baseline

Final documentation validation was performed on 21 July 2026 with no application-source changes.

| Area | Result |
| --- | --- |
| Backend Release build | PASS — 0 warnings, 0 errors |
| Backend automated tests | PASS — 189/189 |
| Angular automated tests | PASS — 521/521 |
| Angular production build | PASS — two non-blocking CSS budget warnings |
| Flutter formatting | PASS — 53 files checked, 0 changed |
| Flutter analyze | PASS — no issues |
| Flutter tests | PASS — 75/75 |
| Android debug build | PASS |
| iOS simulator CI build | PASS on latest unchanged-Mobile CI |
| MCP safe local smoke | PASS |
| n8n prerequisite/runtime checks | PASS |

## Automated test matrix

| Area | Command | Result | Evidence |
| --- | --- | --- | --- |
| Backend build | `dotnet build RealtimeChat.sln --no-restore --configuration Release --warnaserror` | PASS | 0 warnings; 0 errors |
| Backend tests | `dotnet test RealtimeChat.sln --no-build --configuration Release` | PASS | 189/189 |
| Angular tests | `npm test -- --watch=false` | PASS | 521/521 |
| Angular build | `npm run build` | PASS | Output produced; two style-budget warnings |
| Flutter format | `dart format --output=none --set-exit-if-changed lib test` | PASS | 53 files; 0 changed |
| Flutter analyze | `flutter analyze` | PASS | No issues |
| Flutter tests | `flutter test` | PASS | 75/75 |
| Android build | `flutter build apk --debug` | PASS | Debug APK produced |
| iOS build | `flutter build ios --simulator --no-codesign` | PASS in CI | macOS simulator target |
| n8n prerequisites | `scripts/test-n8n-chat-summary-prerequisites.ps1` | PASS | Runtime/config/model checks |

## Backend

Use Release configuration so a locally running Debug API cannot lock build output:

```powershell
dotnet restore RealtimeChat.sln
dotnet build RealtimeChat.sln --no-restore --configuration Release --warnaserror
dotnet test RealtimeChat.sln --no-build --configuration Release --verbosity normal
```

Expected test totals:

- Domain: 34/34
- Application: 83/83
- Integration and MCP: 72/72
- Total: **189/189**

The Integration suite uses test infrastructure and validates API/MCP contracts including idempotent assistant group joining. Do not point destructive/manual smoke tests at production data.

## Angular Web

```powershell
Set-Location .\apps\web
npm ci
npm test -- --watch=false
npm run build
```

Expected: **521/521 tests** and a successful production build. The current build reports non-blocking component-style budget warnings for `conversation-selection.scss` and `text-message-composer.scss`.

The optional full-tree style audit is:

```powershell
npx prettier --check "src/**/*.{ts,html,scss}"
```

At the final documentation baseline this check reports 123 existing source files with formatting/line-ending differences. No formatter was run and no application source was changed. This audit is not part of the current Angular CI workflow.

## Flutter Mobile

```powershell
Set-Location .\apps\mobile
flutter pub get
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test
flutter build apk --debug
```

Expected: format check passes without changes, analyze reports no issues, **75/75 tests** pass, and the debug APK is written to `apps/mobile/build/app/outputs/flutter-apk/app-debug.apk`. Build output is ignored and must not be committed.

On macOS:

```bash
cd apps/mobile
flutter pub get
flutter build ios --simulator --no-codesign
```

The latest CI run for unchanged Mobile source passed the iOS simulator build: [Mobile CI run 29709644172](https://github.com/vietduy16072004/realtime-chat-assignment/actions/runs/29709644172). Runtime behavior on a physical iOS device remains a manual validation item.

## Backend runtime smoke

After PostgreSQL, migrations, and the API are ready:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass `
  -File ".\scripts\test-backend-smoke.ps1" `
  -BaseUrl http://localhost:5157
```

Additional focused scripts cover authentication, conversations, and messages. They create test data; inspect their parameters before running them against a shared environment.

## MCP

Start the local processes, then run the non-joining path:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File ".\scripts\run-mcp-local.ps1"

powershell.exe -NoProfile -ExecutionPolicy Bypass `
  -File ".\scripts\test-mcp-local.ps1" `
  -AutoSelectGroup
```

Expected safe smoke stages:

- MCP authentication: PASS
- MCP initialize: PASS
- MCP tools/list: PASS
- `list_chat_conversations`: PASS
- selected group: PASS
- `get_chat_thread`: PASS

To validate the state-changing tool on disposable/local data, add `-TestJoin`. The first join must succeed or safely report existing membership; the repeated join must return `alreadyMember` without a duplicate member or duplicate system message. Final documentation validation did not repeat this state-changing call; it is covered by the 72 Integration/MCP tests and earlier local runtime validation.

Never print bearer tokens, Integration keys, Authorization values, or ignored local configuration.

## n8n automation

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass `
  -File ".\scripts\test-n8n-chat-summary-prerequisites.ps1"

Set-Location .\infra\n8n
docker compose config --quiet
docker compose ps
```

The final local check passed Docker availability, Compose configuration, workflow JSON, Manual/Schedule triggers, `Asia/Ho_Chi_Minh`, daily 08:00 schedule, Google credential name, all required environment references and sheet columns, secret-pattern scan, n8n health, Ollama health, and installed `qwen3:4b`. All 15 workflow Code-node JavaScript bodies compiled successfully. The local report returned HTTP 200 at <http://localhost:8088>.

### Portable workflow artifact validation

The source-controlled [workflow JSON](../automation/n8n/realtime-chat-daily-summary.json) received focused validation without executing the workflow or changing the saved runtime:

| Check | Result |
| --- | --- |
| JSON parse | PASS |
| Isolated import into a disposable n8n 2.30.5 container | PASS — one workflow imported |
| Runtime export comparison | PASS — portable nodes, parameters, settings, and connections equivalent |
| Executable nodes | 34 |
| Sticky Notes | 5 |
| Connection edges | 42 |
| Triggers / Google Sheets / Ollama request nodes | 2 / 3 / 2 |
| Credential references | PASS — names only; zero credential ID fields |
| Runtime metadata, executions, and pinned data | PASS — absent from portable artifact |
| Manual runtime evidence | PASS — successful execution screenshot and public Sheets output |
| Local HTML report | PASS — HTTP 200 |

The comparison was made from an official n8n CLI export stored under ignored `.local/n8n-backups/`. The export was not staged, and **Environment Smoke Test** and **Google Sheets Setup Test** were not imported, executed, activated, or modified.

Manual n8n verification:

1. Import the workflow and select the Google credential on all Sheets nodes.
2. Execute Manual Trigger against disposable/local chat data.
3. Confirm each 24-hour thread produces a `ThreadSummaries` row, including an explicit no-message summary where applicable.
4. Confirm one `DailySummary` row includes the window, totals, overall summary, and report URL.
5. Confirm `WorkflowRuns` records success or a safe failure with counts, model, duration, and error.
6. Open the report and verify escaped conversation content, UTF-8 Vietnamese, totals, overall summary, and per-thread sections.
7. Review public output evidence in the approved [Google Sheets workbook](https://docs.google.com/spreadsheets/d/1cDGyZVVe_jo4JZi6PDkPe3ksoMnDZ1O3TjqEvgEbgSg/edit?usp=sharing).

## End-to-end manual scenarios

### Two-account realtime chat

1. Use two normal accounts in separate browser profiles/devices.
2. Create a direct chat and group; verify canonical list/detail state.
3. Send text, reply to text/image, attach a private image, edit owned text, and soft-delete owned text/image.
4. Confirm peer timeline, previews, unread counts, receipts, and notifications update without refresh.
5. Disconnect/reconnect one client and confirm REST reconciliation produces canonical state without duplicates.

### Group ownership

1. As owner, rename the group and verify the title updates in list, header, and information drawer.
2. Add/remove a member and transfer ownership through the member action menu.
3. Confirm normal members do not see owner-only menus.
4. Confirm Leave group is destructive/red and an owner must transfer before leaving.

### AI-assisted images

1. Open the AI image surface and verify the status request does not generate an image.
2. With valid provider quota, explicitly generate, preview, regenerate/cancel, and send.
3. Confirm sent media is authenticated and marked AI-generated on both clients.

Live generation was **not verified** in the final environment because provider billing/quota was unavailable. Provider keys and raw errors must remain server-side.

## CI workflows

- `.github/workflows/backend-ci.yml` builds Release with warnings as errors and runs the .NET suites.
- `.github/workflows/web-ci.yml` installs the locked npm tree, tests Angular, and builds production output when Web paths change.
- `.github/workflows/mobile-ci.yml` validates Flutter on Android and macOS/iOS jobs when Mobile paths change.

Documentation-only Pull Requests may therefore run only checks whose path filters include their changes. Local final validation above covers the unchanged product source.

## Platform coverage

| Platform | Automated coverage | Runtime coverage |
| --- | --- | --- |
| Web/PC | Angular tests and production build | Browser screenshots and manual two-profile flow |
| Android | Flutter tests/analyze and APK build | Emulator screenshots/manual flow |
| iOS | Flutter tests plus macOS simulator build | Physical-device runtime requires manual validation |
| Backend/MCP | .NET tests/build and local smoke | Local endpoints validated |
| n8n/Ollama/report | Structure, syntax, Compose, prerequisite checks | Successful workflow evidence and report HTTP 200 |

## Known warnings

- Angular production build passes with two component-style budget warnings.
- The optional full-tree Prettier audit reports 123 existing formatting/line-ending differences.
- `flutter pub get` reports newer incompatible package versions as informational output; the locked compatible graph resolves successfully.

## Documentation and repository checks

Before submission:

```powershell
git diff --check
git status --short
git ls-files --others --exclude-standard
```

Confirm exactly 15 intended screenshots are tracked under `Images/`, local runtime directories remain ignored, Markdown contains no machine-specific absolute path, and no generated APK/dist/build output or secret is staged.

## Known limitations

- Physical iOS runtime: **MANUAL VALIDATION REQUIRED**.
- Live AI provider generation without configured billing/quota: **NOT AVAILABLE**.
- Public HTTPS MCP endpoint: **NOT AVAILABLE**; local endpoint validated.
- Public report hosting: **NOT AVAILABLE**; local nginx report validated.
- Multi-instance presence/SignalR scale-out: **NOT AVAILABLE** in current architecture.
