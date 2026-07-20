[CmdletBinding()]
param(
    [string] $RepositoryRoot,
    [switch] $TestIntegrationApi
)

$ErrorActionPreference = 'Stop'
$RepositoryRoot = if ([string]::IsNullOrWhiteSpace($RepositoryRoot)) {
    Split-Path -Parent $PSScriptRoot
}
else {
    (Resolve-Path -LiteralPath $RepositoryRoot).Path
}
$failures = New-Object System.Collections.Generic.List[string]

function Add-CheckResult {
    param(
        [Parameter(Mandatory)] [string] $Name,
        [Parameter(Mandatory)] [bool] $Passed,
        [string] $Detail
    )

    if ($Passed) {
        Write-Output ("{0}: PASS{1}" -f $Name, $(if ($Detail) { " - $Detail" } else { '' }))
        return
    }

    Write-Output ("{0}: FAIL{1}" -f $Name, $(if ($Detail) { " - $Detail" } else { '' }))
    $failures.Add($Name)
}

function Test-HttpStatus {
    param(
        [Parameter(Mandatory)] [string] $Name,
        [Parameter(Mandatory)] [string] $Url,
        [hashtable] $Headers = @{}
    )

    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri $Url -Headers $Headers -TimeoutSec 15
        Add-CheckResult -Name $Name -Passed ($response.StatusCode -ge 200 -and $response.StatusCode -lt 300) `
            -Detail ("HTTP {0}" -f [int]$response.StatusCode)
    }
    catch {
        $status = $_.Exception.Response.StatusCode.value__
        $detail = if ($status) { "HTTP $status" } else { $_.Exception.Message }
        Add-CheckResult -Name $Name -Passed $false -Detail $detail
    }
}

$infraDirectory = Join-Path $RepositoryRoot 'infra/n8n'
$composePath = Join-Path $infraDirectory 'compose.yml'
$workflowPath = Join-Path $RepositoryRoot 'automation/n8n/realtime-chat-daily-summary.json'

Add-CheckResult -Name 'Docker CLI' -Passed ($null -ne (Get-Command docker -ErrorAction SilentlyContinue))
Add-CheckResult -Name 'Docker Compose file' -Passed (Test-Path -LiteralPath $composePath -PathType Leaf)
Add-CheckResult -Name 'Workflow JSON file' -Passed (Test-Path -LiteralPath $workflowPath -PathType Leaf)

if ($failures.Count -eq 0) {
    & docker compose --project-directory $infraDirectory -f $composePath config --quiet
    Add-CheckResult -Name 'Docker Compose validation' -Passed ($LASTEXITCODE -eq 0)
}

if (Test-Path -LiteralPath $workflowPath -PathType Leaf) {
    try {
        $rawWorkflow = Get-Content -Raw -Encoding UTF8 -LiteralPath $workflowPath
        $workflow = $rawWorkflow | ConvertFrom-Json
        Add-CheckResult -Name 'Workflow JSON syntax' -Passed $true

        $nodeTypes = @($workflow.nodes | ForEach-Object { $_.type })
        Add-CheckResult -Name 'Manual Trigger present' -Passed ($nodeTypes -contains 'n8n-nodes-base.manualTrigger')
        Add-CheckResult -Name 'Schedule Trigger present' -Passed ($nodeTypes -contains 'n8n-nodes-base.scheduleTrigger')
        Add-CheckResult -Name 'Workflow timezone' -Passed ($workflow.settings.timezone -eq 'Asia/Ho_Chi_Minh')

        $schedule = @($workflow.nodes | Where-Object { $_.type -eq 'n8n-nodes-base.scheduleTrigger' })[0]
        $dailyRule = @($schedule.parameters.rule.interval)[0]
        Add-CheckResult -Name 'Daily 08:00 schedule' -Passed `
            ($dailyRule.field -eq 'days' -and $dailyRule.daysInterval -eq 1 -and `
                $dailyRule.triggerAtHour -eq 8 -and $dailyRule.triggerAtMinute -eq 0)

        $googleNodes = @($workflow.nodes | Where-Object { $_.type -eq 'n8n-nodes-base.googleSheets' })
        $credentialNames = @($googleNodes | ForEach-Object { $_.credentials.googleApi.name } | Sort-Object -Unique)
        Add-CheckResult -Name 'Google credential reference' -Passed `
            ($googleNodes.Count -ge 3 -and $credentialNames.Count -eq 1 -and `
                $credentialNames[0] -eq 'Realtime Chat Google Sheets')

        $requiredEnvironmentNames = @(
            'CHAT_INTEGRATION_BASE_URL',
            'CHAT_INTEGRATION_KEY',
            'OLLAMA_BASE_URL',
            'OLLAMA_MODEL',
            'GOOGLE_SHEETS_SPREADSHEET_ID',
            'REPORT_PUBLIC_URL'
        )
        foreach ($name in $requiredEnvironmentNames) {
            Add-CheckResult -Name ("Workflow references {0}" -f $name) `
                -Passed ($rawWorkflow -match [regex]::Escape("`$env.$name"))
        }

        $requiredColumns = @(
            'GeneratedAt', 'ConversationId', 'ConversationName', 'ConversationType',
            'MessageCount', 'LastMessageAt', 'Summary', 'WindowStart', 'WindowEnd',
            'ConversationCount', 'OverallSummary', 'ReportUrl', 'RunAt', 'Status',
            'ConversationsProcessed', 'MessagesProcessed', 'Model', 'DurationSeconds', 'Error'
        )
        foreach ($column in $requiredColumns) {
            Add-CheckResult -Name ("Workflow column {0}" -f $column) -Passed ($rawWorkflow -match ('"' + $column + '"'))
        }

        $forbiddenPatterns = @(
            ('-----BEGIN ' + 'PRIVATE KEY-----'),
            'sk-proj-[A-Za-z0-9_-]{8,}',
            'Authorization\s*:\s*Bearer\s+[A-Za-z0-9._~+/-]{16,}'
        )
        $forbiddenFound = $false
        foreach ($pattern in $forbiddenPatterns) {
            if ($rawWorkflow -match $pattern) { $forbiddenFound = $true }
        }
        Add-CheckResult -Name 'Workflow contains no secret-like value' -Passed (-not $forbiddenFound)
    }
    catch {
        Add-CheckResult -Name 'Workflow JSON syntax' -Passed $false -Detail $_.Exception.Message
    }
}

$n8nPort = if ($env:N8N_HOST_PORT) { $env:N8N_HOST_PORT } else { '5678' }
Test-HttpStatus -Name 'n8n health' -Url ("http://localhost:{0}/healthz" -f $n8nPort)

$ollamaBaseUrl = if ($env:OLLAMA_BASE_URL) { $env:OLLAMA_BASE_URL } else { 'http://host.docker.internal:11434' }
$ollamaCheckUrl = $ollamaBaseUrl.Replace('host.docker.internal', 'localhost').TrimEnd('/')
try {
    $tags = Invoke-RestMethod -Method Get -Uri ($ollamaCheckUrl + '/api/tags') -TimeoutSec 15
    $model = if ($env:OLLAMA_MODEL) { $env:OLLAMA_MODEL } else { 'qwen3:4b' }
    $modelNames = @($tags.models | ForEach-Object { $_.name })
    Add-CheckResult -Name 'Ollama health' -Passed $true
    Add-CheckResult -Name 'Ollama model installed' -Passed ($modelNames -contains $model) -Detail $model
}
catch {
    Add-CheckResult -Name 'Ollama health' -Passed $false -Detail $_.Exception.Message
}

if ($TestIntegrationApi) {
    $baseUrl = $env:CHAT_INTEGRATION_BASE_URL
    $integrationKey = $env:CHAT_INTEGRATION_KEY
    if ([string]::IsNullOrWhiteSpace($baseUrl) -or [string]::IsNullOrWhiteSpace($integrationKey)) {
        Add-CheckResult -Name 'Integration API runtime configuration' -Passed $false `
            -Detail 'Required environment variables are not set in this process.'
    }
    else {
        Test-HttpStatus -Name 'Integration API authentication' `
            -Url ($baseUrl.TrimEnd('/') + '/api/integration/conversations?limit=1') `
            -Headers @{ 'X-Integration-Key' = $integrationKey }
    }
}

if ($failures.Count -gt 0) {
    Write-Output ("Prerequisite validation failed: {0} check(s)." -f $failures.Count)
    exit 1
}

Write-Output 'All requested prerequisite checks passed.'
exit 0
