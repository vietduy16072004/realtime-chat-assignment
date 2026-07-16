param(
    [string]$BaseUrl = "http://localhost:5160"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$baseAddress = $BaseUrl.TrimEnd("/")
$failed = 0

function Invoke-Suite {
    param(
        [string]$Name,
        [scriptblock]$Action
    )

    try {
        & $Action
        if ($LASTEXITCODE -ne 0) {
            throw "$Name returned exit code $LASTEXITCODE."
        }
        Write-Host "[PASS] $Name"
    }
    catch {
        $script:failed++
        Write-Host "[FAIL] $Name"
    }
}

try {
    foreach ($path in @("api/health", "api/health/live", "api/health/ready")) {
        $response = Invoke-WebRequest -Uri "$baseAddress/$path" -UseBasicParsing -TimeoutSec 20
        if ($response.StatusCode -ne 200) {
            throw "Health prerequisite failed."
        }
    }
    Write-Host "[PASS] Backend health prerequisites"
}
catch {
    Write-Host "[FAIL] Backend health prerequisites"
    exit 1
}

if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable("REALTIMECHAT_INTEGRATION_KEY"))) {
    Write-Host "[FAIL] REALTIMECHAT_INTEGRATION_KEY is not configured in the process environment."
    exit 1
}

Invoke-Suite "Authentication smoke" {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot/test-auth-smoke.ps1" -BaseUrl $baseAddress
}
Invoke-Suite "Conversation smoke" {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot/test-conversations-smoke.ps1" -BaseUrl $baseAddress
}
Invoke-Suite "Message smoke" {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot/test-messages-smoke.ps1" -BaseUrl $baseAddress
}
Invoke-Suite "Realtime smoke" {
    dotnet run --no-build --project "$PSScriptRoot/../apps/backend/tools/RealtimeChat.RealtimeSmoke/RealtimeChat.RealtimeSmoke.csproj" -- --base-url $baseAddress
}
Invoke-Suite "Media smoke" {
    dotnet run --no-build --project "$PSScriptRoot/../apps/backend/tools/RealtimeChat.MediaSmoke/RealtimeChat.MediaSmoke.csproj" -- --base-url $baseAddress
}
Invoke-Suite "Integration smoke" {
    dotnet run --no-build --project "$PSScriptRoot/../apps/backend/tools/RealtimeChat.IntegrationSmoke/RealtimeChat.IntegrationSmoke.csproj" -- --base-url $baseAddress
}

if ($failed -gt 0) {
    Write-Host "Backend smoke summary: FAILURES=$failed"
    exit 1
}

Write-Host "Backend smoke summary: all suites passed."
exit 0
