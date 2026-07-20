[CmdletBinding()]
param([string] $BotUserId)

$ErrorActionPreference = 'Stop'
$repositoryRoot = Split-Path -Parent $PSScriptRoot
$localDirectory = Join-Path $repositoryRoot '.local'
$logDirectory = Join-Path $localDirectory 'logs'
$configurationPath = Join-Path $localDirectory 'mcp-local.json'
$processPath = Join-Path $localDirectory 'mcp-local-processes.json'
$backendLogPath = Join-Path $logDirectory 'backend.log'
$mcpLogPath = Join-Path $logDirectory 'mcp.log'
$backendUrl = 'http://127.0.0.1:5157'
$mcpUrl = 'http://127.0.0.1:5183'
$startedProcesses = @()

function New-RandomSecret {
    $bytes = New-Object byte[] 48
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($bytes) } finally { $generator.Dispose() }
    return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Get-ValidatedGuidString {
    param([Parameter(Mandatory)] [string] $Value)
    $parsed = [Guid]::Empty
    if (-not [Guid]::TryParse($Value, [ref] $parsed) -or $parsed -eq [Guid]::Empty) {
        throw 'BotUserId must be a valid non-empty GUID.'
    }
    return $parsed.ToString()
}

function Test-AbsoluteHttpUrl {
    param([Parameter(Mandatory)] [string] $Value)
    $uri = $null
    if (-not [Uri]::TryCreate($Value, [UriKind]::Absolute, [ref] $uri)) { return $false }
    return $uri.Scheme -eq 'http' -or $uri.Scheme -eq 'https'
}

function Start-LocalProcess {
    param(
        [Parameter(Mandatory)] [string] $Name,
        [Parameter(Mandatory)] [string] $Project,
        [Parameter(Mandatory)] [string] $Url,
        [Parameter(Mandatory)] [string] $LogPath,
        [Parameter(Mandatory)] [hashtable] $Environment
    )

    $escapedProject = $Project.Replace('"', '""')
    $escapedUrl = $Url.Replace('"', '""')
    $escapedLog = $LogPath.Replace('"', '""')
    $arguments = '/d /s /c "dotnet run --project ""' + $escapedProject +
        '"" -- --urls ""' + $escapedUrl + '"" >> ""' + $escapedLog + '"" 2>&1"'
    $startInfo = New-Object System.Diagnostics.ProcessStartInfo
    $startInfo.FileName = $env:ComSpec
    $startInfo.Arguments = $arguments
    $startInfo.WorkingDirectory = $repositoryRoot
    $startInfo.UseShellExecute = $false
    $startInfo.CreateNoWindow = $true
    foreach ($key in $Environment.Keys) {
        $startInfo.EnvironmentVariables[$key] = [string] $Environment[$key]
    }
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $startInfo
    if (-not $process.Start()) { throw "Unable to start $Name." }
    return $process
}

function Stop-StartedProcesses {
    foreach ($process in @($startedProcesses | Sort-Object Id -Descending)) {
        try {
            if (-not $process.HasExited) {
                & taskkill.exe /PID $process.Id /T /F 2>&1 | Out-Null
            }
        }
        catch { }
    }
}

function Wait-ForHealth {
    param(
        [Parameter(Mandatory)] [string] $Url,
        [Parameter(Mandatory)] [System.Diagnostics.Process[]] $Processes,
        [int] $TimeoutSeconds = 60
    )
    $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
    while ([DateTime]::UtcNow -lt $deadline) {
        foreach ($process in $Processes) {
            if ($process.HasExited) { return $false }
        }
        try {
            $response = Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 3
            if ([int] $response.StatusCode -ge 200 -and [int] $response.StatusCode -lt 300) { return $true }
        }
        catch { }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

function Test-TcpEndpointUnused {
    param([Parameter(Mandatory)] [string] $Url)
    $uri = [Uri] $Url
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $connection = $client.ConnectAsync($uri.Host, $uri.Port)
        if ($connection.Wait(300) -and $client.Connected) { return $false }
        return $true
    }
    catch { return $true }
    finally { $client.Dispose() }
}

function Show-LogTail {
    param([Parameter(Mandatory)] [string] $Label, [Parameter(Mandatory)] [string] $Path)
    Write-Error "$Label startup log tail:" -ErrorAction Continue
    if (Test-Path -LiteralPath $Path) { Get-Content -LiteralPath $Path -Tail 30 }
    else { Write-Output '(log file was not created)' }
}

try {
    New-Item -ItemType Directory -Force -Path $localDirectory, $logDirectory | Out-Null

    if (Test-Path -LiteralPath $processPath -PathType Leaf) {
        $existingProcesses = Get-Content -Raw -LiteralPath $processPath | ConvertFrom-Json
        foreach ($saved in @($existingProcesses.processes)) {
            if (Get-Process -Id ([int] $saved.id) -ErrorAction SilentlyContinue) {
                throw "A saved $($saved.name) launcher process is still running with PID $($saved.id). Run stop-mcp-local.ps1 first."
            }
        }
        Remove-Item -LiteralPath $processPath -Force
    }

    if (Test-Path -LiteralPath $configurationPath -PathType Leaf) {
        $configuration = Get-Content -Raw -LiteralPath $configurationPath | ConvertFrom-Json
        $integrationKey = [string] $configuration.IntegrationKey
        $mcpAccessToken = [string] $configuration.McpAccessToken
        $configuredBotUserId = [string] $configuration.ChatGptBotUserId
        if ([string]::IsNullOrWhiteSpace($integrationKey) -or [string]::IsNullOrWhiteSpace($mcpAccessToken)) {
            throw 'Existing local MCP configuration is missing one or more secrets.'
        }
        if ($integrationKey -eq $mcpAccessToken) { throw 'Integration Key and MCP Access Token must be different.' }
        if (-not [string]::IsNullOrWhiteSpace($BotUserId)) {
            $configuredBotUserId = Get-ValidatedGuidString -Value $BotUserId
        }
        else {
            $configuredBotUserId = Get-ValidatedGuidString -Value $configuredBotUserId
        }
        if (-not [string]::IsNullOrWhiteSpace([string] $configuration.BackendUrl)) {
            $backendUrl = [string] $configuration.BackendUrl
        }
        if (-not [string]::IsNullOrWhiteSpace([string] $configuration.McpUrl)) {
            $mcpUrl = [string] $configuration.McpUrl
        }
    }
    else {
        if ([string]::IsNullOrWhiteSpace($BotUserId)) {
            throw 'First run requires -BotUserId with the dedicated ChatGPT Assistant user UUID.'
        }
        $configuredBotUserId = Get-ValidatedGuidString -Value $BotUserId
        $integrationKey = New-RandomSecret
        do { $mcpAccessToken = New-RandomSecret } while ($mcpAccessToken -eq $integrationKey)
    }
    if (-not (Test-AbsoluteHttpUrl -Value $backendUrl)) { throw 'BackendUrl must be an absolute HTTP or HTTPS URL.' }
    if (-not (Test-AbsoluteHttpUrl -Value $mcpUrl)) { throw 'McpUrl must be an absolute HTTP or HTTPS URL.' }
    if (-not (Test-TcpEndpointUnused -Url $backendUrl)) { throw "Backend URL is already in use: $backendUrl" }
    if (-not (Test-TcpEndpointUnused -Url $mcpUrl)) { throw "MCP URL is already in use: $mcpUrl" }

    [ordered]@{
        IntegrationKey = $integrationKey
        McpAccessToken = $mcpAccessToken
        ChatGptBotUserId = $configuredBotUserId
        BackendUrl = $backendUrl
        McpUrl = $mcpUrl
    } | ConvertTo-Json | Set-Content -LiteralPath $configurationPath -Encoding UTF8

    Set-Content -LiteralPath $backendLogPath -Value '' -Encoding UTF8
    Set-Content -LiteralPath $mcpLogPath -Value '' -Encoding UTF8
    Write-Output "Configuration: $configurationPath"
    Write-Output ('Integration Key present: {0}; length: {1}' -f (-not [string]::IsNullOrWhiteSpace($integrationKey)), $integrationKey.Length)
    Write-Output ('MCP Access Token present: {0}; length: {1}' -f (-not [string]::IsNullOrWhiteSpace($mcpAccessToken)), $mcpAccessToken.Length)

    $backend = Start-LocalProcess -Name 'Backend' `
        -Project 'apps/backend/src/RealtimeChat.Api/RealtimeChat.Api.csproj' `
        -Url $backendUrl -LogPath $backendLogPath `
        -Environment @{
            Integration__ApiKey = $integrationKey
            ChatAssistant__UserId = $configuredBotUserId
        }
    $startedProcesses += $backend
    $mcp = Start-LocalProcess -Name 'MCP' `
        -Project 'apps/backend/src/RealtimeChat.Mcp/RealtimeChat.Mcp.csproj' `
        -Url $mcpUrl -LogPath $mcpLogPath `
        -Environment @{
            Mcp__BackendBaseUrl = $backendUrl
            Mcp__IntegrationKey = $integrationKey
            Mcp__ChatGptBotUserId = $configuredBotUserId
            Mcp__Authentication__Enabled = 'true'
            Mcp__Authentication__AccessToken = $mcpAccessToken
        }
    $startedProcesses += $mcp

    $processManifest = [ordered]@{
        processes = @(
            [ordered]@{ name = 'Backend'; id = $backend.Id; startTimeUtc = $backend.StartTime.ToUniversalTime().ToString('o') },
            [ordered]@{ name = 'MCP'; id = $mcp.Id; startTimeUtc = $mcp.StartTime.ToUniversalTime().ToString('o') }
        )
    }
    $processManifest | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $processPath -Encoding UTF8
    Write-Output ('Backend PID: {0}' -f $backend.Id)
    Write-Output ('MCP PID: {0}' -f $mcp.Id)

    $health = [ordered]@{
        'Backend live' = Wait-ForHealth -Url ($backendUrl.TrimEnd('/') + '/api/health/live') -Processes $startedProcesses
        'Backend ready' = Wait-ForHealth -Url ($backendUrl.TrimEnd('/') + '/api/health/ready') -Processes $startedProcesses
        'MCP live' = Wait-ForHealth -Url ($mcpUrl.TrimEnd('/') + '/health/live') -Processes $startedProcesses
        'MCP ready' = Wait-ForHealth -Url ($mcpUrl.TrimEnd('/') + '/health/ready') -Processes $startedProcesses
    }
    foreach ($entry in $health.GetEnumerator()) {
        Write-Output ('{0}: {1}' -f $entry.Key, $(if ($entry.Value) { 'PASS' } else { 'FAIL' }))
    }
    if (@($health.Values | Where-Object { -not $_ }).Count -gt 0) {
        throw 'One or more service health checks did not pass within 60 seconds.'
    }

    & (Join-Path $PSScriptRoot 'test-mcp-local.ps1')
    if ($LASTEXITCODE -ne 0) { throw 'Automatic MCP smoke test failed.' }
}
catch {
    Write-Error $_.Exception.Message -ErrorAction Continue
    if ($startedProcesses.Count -gt 0) {
        Show-LogTail -Label 'Backend' -Path $backendLogPath
        Show-LogTail -Label 'MCP' -Path $mcpLogPath
    }
    Stop-StartedProcesses
    if (Test-Path -LiteralPath $processPath) { Remove-Item -LiteralPath $processPath -Force }
    exit 1
}

exit 0
