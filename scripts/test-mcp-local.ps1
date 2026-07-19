[CmdletBinding()]
param(
    [string] $ConversationId,
    [switch] $TestJoin,
    [switch] $AutoSelectGroup
)

$ErrorActionPreference = 'Stop'
$repositoryRoot = Split-Path -Parent $PSScriptRoot
$configurationPath = Join-Path $repositoryRoot '.local\mcp-local.json'

function ConvertTo-SafeDiagnosticText {
    param([AllowNull()] [string] $Value)

    if ([string]::IsNullOrWhiteSpace($Value)) { return 'none' }
    $safe = $Value -replace '(?i)Bearer\s+\S+', 'Bearer [redacted]'
    $safe = $safe -replace '(?i)(IntegrationKey|McpAccessToken)\s*[:=]\s*\S+', '$1=[redacted]'
    $safe = $safe -replace '[\r\n]+', ' '
    if ($safe.Length -gt 300) { $safe = $safe.Substring(0, 300) }
    return $safe
}

function New-McpFailure {
    param(
        [Parameter(Mandatory)] [string] $ToolName,
        [AllowNull()] [Nullable[int]] $HttpStatus,
        [AllowNull()] [string] $JsonRpcCode,
        [AllowNull()] [string] $SafeMessage,
        [bool] $ParsingFailed
    )

    $exception = New-Object System.Exception('MCP operation failed.')
    $exception.Data['ToolName'] = $ToolName
    $exception.Data['HttpStatus'] = if ($null -eq $HttpStatus) { 'unavailable' } else { [string] $HttpStatus }
    $exception.Data['JsonRpcCode'] = if ([string]::IsNullOrWhiteSpace($JsonRpcCode)) { 'none' } else { $JsonRpcCode }
    $exception.Data['SafeMessage'] = ConvertTo-SafeDiagnosticText -Value $SafeMessage
    $exception.Data['ParsingFailed'] = $ParsingFailed
    return $exception
}

function Write-McpFailureDiagnostic {
    param([Parameter(Mandatory)] [System.Exception] $Exception)

    Write-Output ('MCP failure tool: {0}' -f $Exception.Data['ToolName'])
    Write-Output ('MCP failure HTTP status: {0}' -f $Exception.Data['HttpStatus'])
    Write-Output ('MCP failure JSON-RPC error code: {0}' -f $Exception.Data['JsonRpcCode'])
    Write-Output ('MCP failure message: {0}' -f $Exception.Data['SafeMessage'])
    Write-Output ('MCP failure result parsing failed: {0}' -f $Exception.Data['ParsingFailed'])
}

function ConvertFrom-McpResponseBody {
    param(
        [Parameter(Mandatory)] [string] $Body,
        [AllowNull()] [string] $ContentType,
        [Parameter(Mandatory)] [string] $OperationName,
        [AllowNull()] [Nullable[int]] $HttpStatus
    )

    try {
        if ($ContentType -like 'text/event-stream*') {
            $dataLine = $Body -split "`r?`n" |
                Where-Object { $_.TrimStart().StartsWith('data:', [System.StringComparison]::Ordinal) } |
                Select-Object -First 1
            if ([string]::IsNullOrWhiteSpace($dataLine)) {
                throw 'The MCP server returned an empty event stream.'
            }
            $Body = $dataLine.Substring($dataLine.IndexOf('data:') + 5).Trim()
        }
        return $Body | ConvertFrom-Json
    }
    catch {
        throw (New-McpFailure -ToolName $OperationName -HttpStatus $HttpStatus `
            -JsonRpcCode $null -SafeMessage 'The MCP response was not valid JSON.' -ParsingFailed $true)
    }
}

function Get-WebExceptionResponseBody {
    param([Parameter(Mandatory)] [System.Net.WebException] $Exception)

    if ($null -eq $Exception.Response) { return $null }
    $stream = $Exception.Response.GetResponseStream()
    if ($null -eq $stream) { return $null }
    $reader = New-Object System.IO.StreamReader($stream)
    try { return $reader.ReadToEnd() } finally { $reader.Dispose() }
}

function Invoke-McpRequest {
    param(
        [Parameter(Mandatory)] [string] $Method,
        [Parameter(Mandatory)] $Parameters,
        [Parameter(Mandatory)] [string] $Token,
        [Parameter(Mandatory)] [string] $McpEndpoint,
        [Parameter(Mandatory)] [string] $OperationName
    )

    $request = @{
        jsonrpc = '2.0'
        id = [Guid]::NewGuid().ToString('N')
        method = $Method
        params = $Parameters
    } | ConvertTo-Json -Depth 12 -Compress
    $headers = @{
        Authorization = 'Bearer ' + $Token
        Accept = 'application/json, text/event-stream'
    }

    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri $McpEndpoint -Method Post `
            -Headers $headers -ContentType 'application/json' -Body $request
        $httpStatus = [int] $response.StatusCode
        $rpc = ConvertFrom-McpResponseBody -Body ([string] $response.Content) `
            -ContentType ([string] $response.Headers['Content-Type']) `
            -OperationName $OperationName -HttpStatus $httpStatus
    }
    catch [System.Net.WebException] {
        $httpStatus = $null
        $contentType = $null
        $body = Get-WebExceptionResponseBody -Exception $_.Exception
        if ($null -ne $_.Exception.Response) {
            $httpStatus = [int] $_.Exception.Response.StatusCode
            $contentType = [string] $_.Exception.Response.ContentType
        }
        $rpcErrorCode = $null
        $safeMessage = $_.Exception.Message
        if (-not [string]::IsNullOrWhiteSpace($body)) {
            try {
                $errorRpc = ConvertFrom-McpResponseBody -Body $body -ContentType $contentType `
                    -OperationName $OperationName -HttpStatus $httpStatus
                if ($null -ne $errorRpc.error) {
                    $rpcErrorCode = [string] $errorRpc.error.code
                    $safeMessage = [string] $errorRpc.error.message
                }
                elseif ($null -ne $errorRpc.detail) { $safeMessage = [string] $errorRpc.detail }
            }
            catch { }
        }
        throw (New-McpFailure -ToolName $OperationName -HttpStatus $httpStatus `
            -JsonRpcCode $rpcErrorCode -SafeMessage $safeMessage -ParsingFailed $false)
    }

    if ($null -ne $rpc.error) {
        throw (New-McpFailure -ToolName $OperationName -HttpStatus $httpStatus `
            -JsonRpcCode ([string] $rpc.error.code) -SafeMessage ([string] $rpc.error.message) `
            -ParsingFailed $false)
    }
    return [pscustomobject]@{ HttpStatus = $httpStatus; Rpc = $rpc }
}

function Get-McpToolPayload {
    param(
        [Parameter(Mandatory)] $Response,
        [Parameter(Mandatory)] [string] $ToolName
    )

    $result = $Response.Rpc.result
    if ($null -eq $result) {
        throw (New-McpFailure -ToolName $ToolName -HttpStatus $Response.HttpStatus `
            -JsonRpcCode $null -SafeMessage 'The MCP response did not contain a result.' `
            -ParsingFailed $true)
    }

    $textEntries = @($result.content | Where-Object { [string] $_.type -eq 'text' })
    if ($null -ne $result.isError -and [bool] $result.isError) {
        $safeMessage = 'The MCP tool returned an error.'
        if ($textEntries.Count -gt 0) { $safeMessage = [string] $textEntries[0].text }
        throw (New-McpFailure -ToolName $ToolName -HttpStatus $Response.HttpStatus `
            -JsonRpcCode $null -SafeMessage $safeMessage -ParsingFailed $false)
    }

    if ($null -ne $result.structuredContent) { return $result.structuredContent }
    foreach ($entry in $textEntries) {
        if ([string]::IsNullOrWhiteSpace([string] $entry.text)) { continue }
        try { return ([string] $entry.text | ConvertFrom-Json) } catch { }
    }

    throw (New-McpFailure -ToolName $ToolName -HttpStatus $Response.HttpStatus `
        -JsonRpcCode $null -SafeMessage 'No structuredContent or JSON text tool payload was found.' `
        -ParsingFailed $true)
}

function Invoke-McpTool {
    param(
        [Parameter(Mandatory)] [string] $ToolName,
        [Parameter(Mandatory)] [hashtable] $Arguments,
        [Parameter(Mandatory)] [string] $Token,
        [Parameter(Mandatory)] [string] $McpEndpoint
    )

    $response = Invoke-McpRequest -Method 'tools/call' -Parameters @{
        name = $ToolName
        arguments = $Arguments
    } -Token $Token -McpEndpoint $McpEndpoint -OperationName $ToolName
    return Get-McpToolPayload -Response $response -ToolName $ToolName
}

function Test-McpRejectsMissingToken {
    param([Parameter(Mandatory)] [string] $McpEndpoint)

    $request = @{
        jsonrpc = '2.0'
        id = [Guid]::NewGuid().ToString('N')
        method = 'initialize'
        params = @{
            protocolVersion = '2025-11-25'
            capabilities = @{}
            clientInfo = @{ name = 'realtime-chat-local-smoke'; version = '1.0.0' }
        }
    } | ConvertTo-Json -Depth 8 -Compress
    try {
        Invoke-WebRequest -UseBasicParsing -Uri $McpEndpoint -Method Post `
            -Headers @{ Accept = 'application/json, text/event-stream' } `
            -ContentType 'application/json' -Body $request | Out-Null
        return $false
    }
    catch [System.Net.WebException] {
        return $null -ne $_.Exception.Response -and [int] $_.Exception.Response.StatusCode -eq 401
    }
}

if (-not (Test-Path -LiteralPath $configurationPath -PathType Leaf)) {
    throw "Local MCP configuration was not found at $configurationPath. Run run-mcp-local.ps1 first."
}

$configuration = Get-Content -Raw -LiteralPath $configurationPath | ConvertFrom-Json
$token = [string] $configuration.McpAccessToken
$mcpBaseUrl = [string] $configuration.McpUrl
$botUserId = [Guid]::Empty
if ([string]::IsNullOrWhiteSpace($token)) { throw 'MCP access token is missing from local configuration.' }
if ([string]::IsNullOrWhiteSpace($mcpBaseUrl)) { throw 'MCP URL is missing from local configuration.' }
if (-not [Guid]::TryParse([string] $configuration.ChatGptBotUserId, [ref] $botUserId) -or
    $botUserId -eq [Guid]::Empty) { throw 'ChatGptBotUserId is invalid in local configuration.' }
$mcpEndpoint = $mcpBaseUrl.TrimEnd('/') + '/mcp'

$results = [ordered]@{
    'MCP authentication' = $false
    'MCP initialize' = $false
    'MCP tools/list' = $false
    'list_chat_conversations' = $false
}
if ($AutoSelectGroup -and [string]::IsNullOrWhiteSpace($ConversationId)) {
    $results['selected group'] = $false
    $results['get_chat_thread'] = $false
}
elseif (-not [string]::IsNullOrWhiteSpace($ConversationId)) {
    $results['get_chat_thread'] = $false
}
if ($TestJoin) {
    if (-not $AutoSelectGroup -and [string]::IsNullOrWhiteSpace($ConversationId)) {
        throw 'TestJoin requires ConversationId or AutoSelectGroup.'
    }
    Write-Warning 'TestJoin changes database membership by joining the configured bot account to the group.'
    $results['join_group_chat'] = $false
    $results['repeated join alreadyMember'] = $false
}

try {
    $results['MCP authentication'] = Test-McpRejectsMissingToken -McpEndpoint $mcpEndpoint

    $initialize = Invoke-McpRequest -Method 'initialize' -Parameters @{
        protocolVersion = '2025-11-25'
        capabilities = @{}
        clientInfo = @{ name = 'realtime-chat-local-smoke'; version = '1.0.0' }
    } -Token $token -McpEndpoint $mcpEndpoint -OperationName 'initialize'
    $results['MCP initialize'] = ($null -ne $initialize.Rpc.result.serverInfo -and
        $initialize.Rpc.result.serverInfo.name -eq 'realtime-chat-mcp')

    $toolsResponse = Invoke-McpRequest -Method 'tools/list' -Parameters @{} `
        -Token $token -McpEndpoint $mcpEndpoint -OperationName 'tools/list'
    $toolNames = @($toolsResponse.Rpc.result.tools | ForEach-Object { [string] $_.name } | Sort-Object)
    $expectedTools = @('get_chat_thread', 'join_group_chat', 'list_chat_conversations')
    $results['MCP tools/list'] = ($toolNames.Count -eq $expectedTools.Count -and
        (Compare-Object -ReferenceObject $expectedTools -DifferenceObject $toolNames).Count -eq 0)

    $listArguments = @{ limit = 50 }
    if ($AutoSelectGroup -and [string]::IsNullOrWhiteSpace($ConversationId)) {
        $listArguments['conversationType'] = 'Group'
    }
    try {
        $conversationPage = Invoke-McpTool -ToolName 'list_chat_conversations' `
            -Arguments $listArguments -Token $token -McpEndpoint $mcpEndpoint
        $results['list_chat_conversations'] = $true
    }
    catch {
        Write-McpFailureDiagnostic -Exception $_.Exception
        throw
    }

    $parsedConversationId = [Guid]::Empty
    if ($AutoSelectGroup -and [string]::IsNullOrWhiteSpace($ConversationId)) {
        $selectedGroup = @($conversationPage.conversations | Where-Object {
            [string] $_.conversationType -eq 'Group'
        }) | Select-Object -First 1
        if ($null -eq $selectedGroup) {
            throw 'No Group conversation is available for automatic selection.'
        }
        if (-not [Guid]::TryParse([string] $selectedGroup.conversationId, [ref] $parsedConversationId) -or
            $parsedConversationId -eq [Guid]::Empty) {
            throw 'The selected Group conversation has an invalid Conversation ID.'
        }
        if ($parsedConversationId -eq $botUserId) {
            throw 'Automatic selection returned the configured Bot User ID instead of a Conversation ID.'
        }
        Write-Output ('Selected Group Conversation ID: {0}' -f $parsedConversationId)
        Write-Output ('Selected Group Name: {0}' -f (ConvertTo-SafeDiagnosticText -Value ([string] $selectedGroup.title)))
        $results['selected group'] = $true
    }
    elseif (-not [string]::IsNullOrWhiteSpace($ConversationId)) {
        if (-not [Guid]::TryParse($ConversationId, [ref] $parsedConversationId) -or
            $parsedConversationId -eq [Guid]::Empty) { throw 'ConversationId must be a valid non-empty GUID.' }
        if ($parsedConversationId -eq $botUserId) {
            throw 'ConversationId must not be the configured ChatGptBotUserId.'
        }
    }

    if ($parsedConversationId -ne [Guid]::Empty) {
        try {
            $null = Invoke-McpTool -ToolName 'get_chat_thread' -Arguments @{
                conversationId = $parsedConversationId.ToString()
                limit = 100
            } -Token $token -McpEndpoint $mcpEndpoint
            $results['get_chat_thread'] = $true
        }
        catch { Write-McpFailureDiagnostic -Exception $_.Exception }

        if ($TestJoin) {
            try {
                $null = Invoke-McpTool -ToolName 'join_group_chat' -Arguments @{
                    conversationId = $parsedConversationId.ToString()
                } -Token $token -McpEndpoint $mcpEndpoint
                $results['join_group_chat'] = $true
            }
            catch { Write-McpFailureDiagnostic -Exception $_.Exception }

            try {
                $secondJoin = Invoke-McpTool -ToolName 'join_group_chat' -Arguments @{
                    conversationId = $parsedConversationId.ToString()
                } -Token $token -McpEndpoint $mcpEndpoint
                $results['repeated join alreadyMember'] =
                    [string] $secondJoin.membershipStatus -eq 'alreadyMember'
                if (-not $results['repeated join alreadyMember']) {
                    throw (New-McpFailure -ToolName 'join_group_chat' -HttpStatus 200 `
                        -JsonRpcCode $null -SafeMessage 'The repeated join did not return alreadyMember.' `
                        -ParsingFailed $false)
                }
            }
            catch { Write-McpFailureDiagnostic -Exception $_.Exception }
        }
    }
}
catch {
    if ($_.Exception.Data.Contains('ToolName')) {
        if ($_.Exception.Data['ToolName'] -ne 'list_chat_conversations') {
            Write-McpFailureDiagnostic -Exception $_.Exception
        }
    }
    else {
        Write-Error ('MCP smoke test failed: ' + (ConvertTo-SafeDiagnosticText -Value $_.Exception.Message)) `
            -ErrorAction Continue
    }
}

foreach ($entry in $results.GetEnumerator()) {
    $outcome = if ($entry.Value) { 'PASS' } else { 'FAIL' }
    Write-Output ('{0}: {1}' -f $entry.Key, $outcome)
}

if (@($results.Values | Where-Object { -not $_ }).Count -gt 0) { exit 1 }
exit 0
