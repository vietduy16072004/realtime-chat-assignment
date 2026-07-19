$ErrorActionPreference = 'Stop'
$repositoryRoot = Split-Path -Parent $PSScriptRoot
$processPath = Join-Path $repositoryRoot '.local\mcp-local-processes.json'

if (-not (Test-Path -LiteralPath $processPath -PathType Leaf)) {
    Write-Output 'No saved local Backend or MCP launcher processes were found.'
    exit 0
}

$manifest = Get-Content -Raw -LiteralPath $processPath | ConvertFrom-Json
$failed = $false
foreach ($saved in @($manifest.processes)) {
    $process = Get-Process -Id ([int] $saved.id) -ErrorAction SilentlyContinue
    if ($null -eq $process) {
        Write-Output ('{0} PID {1}: not running' -f $saved.name, $saved.id)
        continue
    }

    $expectedStart = [DateTime]::Parse(
        [string] $saved.startTimeUtc,
        [System.Globalization.CultureInfo]::InvariantCulture,
        [System.Globalization.DateTimeStyles]::RoundtripKind).ToUniversalTime()
    $actualStart = $process.StartTime.ToUniversalTime()
    if ([Math]::Abs(($actualStart - $expectedStart).TotalSeconds) -gt 1) {
        Write-Error ('Refusing to stop {0} PID {1}: the PID belongs to a different process instance.' -f $saved.name, $saved.id) -ErrorAction Continue
        $failed = $true
        continue
    }

    & taskkill.exe /PID $process.Id /T /F 2>&1 | Out-Null
    if ($LASTEXITCODE -eq 0) {
        Write-Output ('{0} PID {1}: stopped' -f $saved.name, $saved.id)
    }
    else {
        Write-Error ('Unable to stop {0} PID {1}.' -f $saved.name, $saved.id) -ErrorAction Continue
        $failed = $true
    }
}

if (-not $failed) { Remove-Item -LiteralPath $processPath -Force }
if ($failed) { exit 1 }
exit 0
