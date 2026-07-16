param(
    [string]$BaseUrl = "http://localhost:5157"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$script:passed = 0
$script:failed = 0
$script:password = "MessagesA1-$([Guid]::NewGuid().ToString('N'))"
$script:senderToken = $null
$script:recipientToken = $null
$script:groupMemberToken = $null
$script:outsiderToken = $null
$script:senderId = $null
$script:recipientId = $null
$script:groupMemberId = $null
$script:outsiderId = $null
$script:directId = $null
$script:groupId = $null
$script:messageId = $null
$script:replyId = $null
$script:receiptMessageId = $null
$script:cursor = $null
$script:unreadBeforeRead = $null
$baseAddress = $BaseUrl.TrimEnd("/")
$unique = [Guid]::NewGuid().ToString("N")
$exitCode = 1

function Protect-SensitiveText {
    param([string]$Text)
    if ([string]::IsNullOrEmpty($Text)) { return $Text }
    $safe = $Text
    @($script:password, $script:senderToken, $script:recipientToken, $script:groupMemberToken, $script:outsiderToken) |
        ForEach-Object {
            if (-not [string]::IsNullOrEmpty([string]$_)) { $safe = $safe.Replace([string]$_, "[REDACTED]") }
        }
    return $safe
}

function ConvertFrom-JsonSafely {
    param([string]$Content)
    if ([string]::IsNullOrWhiteSpace($Content)) { return $null }
    try { return $Content | ConvertFrom-Json } catch { return $null }
}

function Get-ResponseContent {
    param($Response)
    if ($null -eq $Response) { return "" }
    $contentProperty = $Response.PSObject.Properties["Content"]
    if ($null -ne $contentProperty -and $null -ne $contentProperty.Value) {
        $readMethod = $contentProperty.Value.PSObject.Methods["ReadAsStringAsync"]
        if ($null -ne $readMethod) { return $contentProperty.Value.ReadAsStringAsync().GetAwaiter().GetResult() }
    }
    $stream = $Response.GetResponseStream()
    if ($null -eq $stream) { return "" }
    $reader = New-Object System.IO.StreamReader($stream)
    try { return $reader.ReadToEnd() } finally { $reader.Dispose(); $stream.Dispose() }
}

function Invoke-Api {
    param([string]$Method, [string]$Path, $Body, [string]$Token)
    $headers = @{}
    if (-not [string]::IsNullOrWhiteSpace($Token)) { $headers["Authorization"] = "Bearer $Token" }
    $parameters = @{ Uri = "$baseAddress$Path"; Method = $Method; Headers = $headers; UseBasicParsing = $true; ErrorAction = "Stop" }
    if ($null -ne $Body) {
        $parameters["ContentType"] = "application/json"
        $parameters["Body"] = $Body | ConvertTo-Json -Depth 10 -Compress
    }
    try {
        $response = Invoke-WebRequest @parameters
        return [PSCustomObject]@{ StatusCode = [int]$response.StatusCode; Body = ConvertFrom-JsonSafely ([string]$response.Content) }
    }
    catch {
        if ($null -eq $_.Exception.Response) { throw (Protect-SensitiveText $_.Exception.Message) }
        return [PSCustomObject]@{
            StatusCode = [int]$_.Exception.Response.StatusCode
            Body = ConvertFrom-JsonSafely (Get-ResponseContent $_.Exception.Response)
        }
    }
}

function Get-Value {
    param($Object, [string]$Name)
    if ($null -eq $Object) { return $null }
    $property = $Object.PSObject.Properties[$Name]
    if ($null -eq $property) { return $null }
    return $property.Value
}

function Assert-Status {
    param($Response, [int]$Expected)
    if ($Response.StatusCode -ne $Expected) {
        $title = [string](Get-Value $Response.Body "title")
        $detail = [string](Get-Value $Response.Body "detail")
        throw (Protect-SensitiveText "Expected HTTP $Expected, received HTTP $($Response.StatusCode); $title $detail")
    }
}

function Assert-True {
    param([bool]$Condition, [string]$Message)
    if (-not $Condition) { throw $Message }
}

function Test-Case {
    param([string]$Name, [scriptblock]$Action)
    try { & $Action; $script:passed++; Write-Host "[PASS] $Name" }
    catch { $script:failed++; Write-Host "[FAIL] $Name - $(Protect-SensitiveText $_.Exception.Message)" }
}

function Register-User {
    param([string]$Role)
    $response = Invoke-Api "POST" "/api/auth/register" @{
        email = "messages-$Role-$unique@example.test"
        username = "messages-$Role-$unique"
        password = $script:password
    }
    Assert-Status $response 200
    $user = Get-Value $response.Body "user"
    return [PSCustomObject]@{
        Id = [string](Get-Value $user "id")
        Token = [string](Get-Value $response.Body "accessToken")
    }
}

function Send-Text {
    param([string]$ConversationId, [string]$Token, [string]$ClientId, [string]$Text, [string]$ReplyId)
    $body = @{ clientMessageId = $ClientId; text = $Text; replyToMessageId = $null }
    if (-not [string]::IsNullOrWhiteSpace($ReplyId)) { $body.replyToMessageId = $ReplyId }
    return Invoke-Api "POST" "/api/conversations/$ConversationId/messages" $body $Token
}

function Get-ConversationSummary {
    param([string]$Token, [string]$ConversationId)
    $response = Invoke-Api "GET" "/api/conversations" $null $Token
    Assert-Status $response 200
    return @($response.Body) | Where-Object { [string](Get-Value $_ "id") -eq $ConversationId } | Select-Object -First 1
}

try {
    Test-Case "1. Health" { Assert-Status (Invoke-Api "GET" "/api/health" $null $null) 200 }

    Test-Case "2. Register runtime users and create group" {
        $sender = Register-User "sender"; $recipient = Register-User "recipient"
        $groupMember = Register-User "group"; $outsider = Register-User "outsider"
        $script:senderId, $script:senderToken = $sender.Id, $sender.Token
        $script:recipientId, $script:recipientToken = $recipient.Id, $recipient.Token
        $script:groupMemberId, $script:groupMemberToken = $groupMember.Id, $groupMember.Token
        $script:outsiderId, $script:outsiderToken = $outsider.Id, $outsider.Token
        $group = Invoke-Api "POST" "/api/conversations/groups" @{
            title = "Messages smoke group"; memberUserIds = @($script:recipientId, $script:groupMemberId)
        } $script:senderToken
        Assert-Status $group 201; $script:groupId = [string](Get-Value $group.Body "id")
    }

    Test-Case "3. Create direct conversation" {
        $response = Invoke-Api "POST" "/api/conversations/direct" @{ otherUserId = $script:recipientId } $script:senderToken
        Assert-Status $response 201; $script:directId = [string](Get-Value $response.Body "id")
    }

    $mainClientId = [Guid]::NewGuid().ToString()
    Test-Case "4. Sender sends text message" {
        $response = Send-Text $script:directId $script:senderToken $mainClientId "Hello messages" $null
        Assert-Status $response 201; $script:messageId = [string](Get-Value $response.Body "id")
    }
    Test-Case "5. Equivalent duplicate returns same id" {
        $response = Send-Text $script:directId $script:senderToken $mainClientId " Hello messages " $null
        Assert-Status $response 200
        Assert-True ([string](Get-Value $response.Body "id") -eq $script:messageId) "Duplicate returned another message."
    }
    Test-Case "6. Different duplicate returns 409" {
        Assert-Status (Send-Text $script:directId $script:senderToken $mainClientId "Different" $null) 409
    }
    Test-Case "7. Recipient lists latest messages" {
        $response = Invoke-Api "GET" "/api/conversations/$script:directId/messages" $null $script:recipientToken
        Assert-Status $response 200
        Assert-True (@(Get-Value $response.Body "items").Count -ge 1) "No messages returned."
    }
    Test-Case "8. Outsider cannot list messages" {
        Assert-Status (Invoke-Api "GET" "/api/conversations/$script:directId/messages" $null $script:outsiderToken) 403
    }
    Test-Case "9. Reply to message" {
        $response = Send-Text $script:directId $script:recipientToken ([Guid]::NewGuid().ToString()) "Reply" $script:messageId
        Assert-Status $response 201; $script:replyId = [string](Get-Value $response.Body "id")
    }
    Test-Case "10. Reply preview is correct" {
        $response = Invoke-Api "GET" "/api/conversations/$script:directId/messages" $null $script:recipientToken
        Assert-Status $response 200
        $reply = @(Get-Value $response.Body "items") | Where-Object { [string](Get-Value $_ "id") -eq $script:replyId } | Select-Object -First 1
        Assert-True ([string](Get-Value (Get-Value $reply "replyTo") "id") -eq $script:messageId) "Reply preview target was incorrect."
    }
    Test-Case "11. Send enough messages for pagination" {
        for ($i = 0; $i -lt 5; $i++) {
            $response = Send-Text $script:directId $script:senderToken ([Guid]::NewGuid().ToString()) "Page $i" $null
            Assert-Status $response 201; $script:receiptMessageId = [string](Get-Value $response.Body "id")
        }
    }
    $firstPageIds = @()
    Test-Case "12. First page respects limit" {
        $response = Invoke-Api "GET" "/api/conversations/$script:directId/messages?limit=3" $null $script:recipientToken
        Assert-Status $response 200; $items = @(Get-Value $response.Body "items")
        Assert-True ($items.Count -eq 3) "First page did not contain three items."
        $script:cursor = [string](Get-Value $response.Body "nextCursor")
        $script:firstPageIds = @($items | ForEach-Object { [string](Get-Value $_ "id") })
    }
    Test-Case "13. Next cursor loads older messages" {
        $response = Invoke-Api "GET" "/api/conversations/$script:directId/messages?cursor=$script:cursor&limit=3" $null $script:recipientToken
        Assert-Status $response 200; $script:secondPageIds = @(@(Get-Value $response.Body "items") | ForEach-Object { [string](Get-Value $_ "id") })
        Assert-True ($script:secondPageIds.Count -gt 0) "Older page was empty."
    }
    Test-Case "14. No duplicate ids across pages" {
        Assert-True (@($script:firstPageIds | Where-Object { $script:secondPageIds -contains $_ }).Count -eq 0) "Pages contained duplicate IDs."
    }
    Test-Case "15. Sender edits own message" {
        $response = Invoke-Api "PATCH" "/api/conversations/$script:directId/messages/$script:messageId" @{ text = "Edited message" } $script:senderToken
        Assert-Status $response 200; Assert-True ([string](Get-Value $response.Body "text") -eq "Edited message") "Edit failed."
    }
    Test-Case "16. Recipient cannot edit sender message" {
        Assert-Status (Invoke-Api "PATCH" "/api/conversations/$script:directId/messages/$script:messageId" @{ text = "Blocked" } $script:recipientToken) 403
    }
    Test-Case "17. Sender soft-deletes message" {
        Assert-Status (Invoke-Api "DELETE" "/api/conversations/$script:directId/messages/$script:messageId" $null $script:senderToken) 204
    }
    Test-Case "18. Deleted message hides text" {
        $response = Invoke-Api "GET" "/api/conversations/$script:directId/messages?limit=100" $null $script:recipientToken
        Assert-Status $response 200
        $deleted = @(Get-Value $response.Body "items") | Where-Object { [string](Get-Value $_ "id") -eq $script:messageId } | Select-Object -First 1
        Assert-True ([bool](Get-Value $deleted "isDeleted")) "Message was not marked deleted."
        Assert-True ($null -eq (Get-Value $deleted "text")) "Deleted text was exposed."
    }
    Test-Case "19. Repeated delete is idempotent" {
        Assert-Status (Invoke-Api "DELETE" "/api/conversations/$script:directId/messages/$script:messageId" $null $script:senderToken) 204
    }
    Test-Case "20. Recipient marks delivered" {
        $summary = Get-ConversationSummary $script:recipientToken $script:directId
        $script:unreadBeforeRead = [int](Get-Value $summary "unreadCount")
        Assert-Status (Invoke-Api "POST" "/api/conversations/$script:directId/messages/$script:receiptMessageId/delivered" $null $script:recipientToken) 204
    }
    Test-Case "21. Repeated delivered is idempotent" {
        Assert-Status (Invoke-Api "POST" "/api/conversations/$script:directId/messages/$script:receiptMessageId/delivered" $null $script:recipientToken) 204
    }
    Test-Case "22. Recipient marks read" {
        Assert-Status (Invoke-Api "POST" "/api/conversations/$script:directId/messages/$script:receiptMessageId/read" $null $script:recipientToken) 204
    }
    Test-Case "23. Repeated read is idempotent" {
        Assert-Status (Invoke-Api "POST" "/api/conversations/$script:directId/messages/$script:receiptMessageId/read" $null $script:recipientToken) 204
    }
    Test-Case "24. Sender cannot receipt own message" {
        Assert-Status (Invoke-Api "POST" "/api/conversations/$script:directId/messages/$script:receiptMessageId/read" $null $script:senderToken) 400
    }
    Test-Case "25. Conversation list has last-message preview" {
        $summary = Get-ConversationSummary $script:recipientToken $script:directId
        Assert-True ($null -ne (Get-Value $summary "lastMessage")) "Last-message preview was missing."
    }
    Test-Case "26. Unread count before read was positive" {
        Assert-True ($script:unreadBeforeRead -gt 0) "Unread count before read was not positive."
    }
    Test-Case "27. Unread count decreases after read" {
        $summary = Get-ConversationSummary $script:recipientToken $script:directId
        Assert-True ([int](Get-Value $summary "unreadCount") -eq ($script:unreadBeforeRead - 1)) "Unread count did not decrease by one."
    }
    Test-Case "28. Group member can send group message" {
        Assert-Status (Send-Text $script:groupId $script:groupMemberToken ([Guid]::NewGuid().ToString()) "Group message" $null) 201
    }
    Test-Case "29. Outsider cannot send group message" {
        Assert-Status (Send-Text $script:groupId $script:outsiderToken ([Guid]::NewGuid().ToString()) "Blocked" $null) 403
    }
    Test-Case "30. Unauthenticated message list returns 401" {
        Assert-Status (Invoke-Api "GET" "/api/conversations/$script:directId/messages" $null $null) 401
    }

    Write-Host "Smoke-test summary: PASS=$script:passed FAIL=$script:failed TOTAL=$($script:passed + $script:failed)"
    if ($script:failed -eq 0) { $exitCode = 0 }
}
catch {
    $script:failed++; Write-Host "[FAIL] Smoke-test execution - $(Protect-SensitiveText $_.Exception.Message)"
    Write-Host "Smoke-test summary: PASS=$script:passed FAIL=$script:failed TOTAL=$($script:passed + $script:failed)"
}
finally {
    @("password", "senderToken", "recipientToken", "groupMemberToken", "outsiderToken") |
        ForEach-Object { Remove-Variable -Name $_ -Scope Script -ErrorAction SilentlyContinue }
}

exit $exitCode
