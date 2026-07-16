param(
    [string]$BaseUrl = "http://localhost:5157"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$script:passed = 0
$script:failed = 0
$script:password = "ConversationA1-$([Guid]::NewGuid().ToString('N'))"
$script:ownerToken = $null
$script:memberToken = $null
$script:secondMemberToken = $null
$script:outsiderToken = $null
$script:ownerId = $null
$script:memberId = $null
$script:secondMemberId = $null
$script:outsiderId = $null
$script:directId = $null
$script:groupId = $null
$baseAddress = $BaseUrl.TrimEnd("/")
$unique = [Guid]::NewGuid().ToString("N")
$exitCode = 1

function Protect-SensitiveText {
    param([string]$Text)
    if ([string]::IsNullOrEmpty($Text)) { return $Text }
    $protected = $Text
    @($script:password, $script:ownerToken, $script:memberToken, $script:secondMemberToken, $script:outsiderToken) |
        ForEach-Object {
            if (-not [string]::IsNullOrEmpty([string]$_)) {
                $protected = $protected.Replace([string]$_, "[REDACTED]")
            }
        }
    return $protected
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
        if ($null -ne $readMethod) {
            return $contentProperty.Value.ReadAsStringAsync().GetAwaiter().GetResult()
        }
    }
    $stream = $Response.GetResponseStream()
    if ($null -eq $stream) { return "" }
    $reader = New-Object System.IO.StreamReader($stream)
    try { return $reader.ReadToEnd() }
    finally { $reader.Dispose(); $stream.Dispose() }
}

function Invoke-ApiRequest {
    param(
        [Parameter(Mandatory = $true)][string]$Method,
        [Parameter(Mandatory = $true)][string]$Path,
        $Body,
        [string]$AccessToken
    )
    $headers = @{}
    if (-not [string]::IsNullOrWhiteSpace($AccessToken)) {
        $headers["Authorization"] = "Bearer $AccessToken"
    }
    $parameters = @{
        Uri = "$baseAddress$Path"
        Method = $Method
        Headers = $headers
        UseBasicParsing = $true
        ErrorAction = "Stop"
    }
    if ($null -ne $Body) {
        $parameters["ContentType"] = "application/json"
        $parameters["Body"] = $Body | ConvertTo-Json -Depth 10 -Compress
    }
    try {
        $response = Invoke-WebRequest @parameters
        return [PSCustomObject]@{
            StatusCode = [int]$response.StatusCode
            Body = ConvertFrom-JsonSafely ([string]$response.Content)
        }
    }
    catch {
        $errorResponse = $_.Exception.Response
        if ($null -eq $errorResponse) {
            throw (Protect-SensitiveText $_.Exception.Message)
        }
        return [PSCustomObject]@{
            StatusCode = [int]$errorResponse.StatusCode
            Body = ConvertFrom-JsonSafely (Get-ResponseContent $errorResponse)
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

function Invoke-SmokeTest {
    param([string]$Name, [scriptblock]$Action)
    try {
        & $Action
        $script:passed++
        Write-Host "[PASS] $Name"
    }
    catch {
        $script:failed++
        Write-Host "[FAIL] $Name - $(Protect-SensitiveText $_.Exception.Message)"
    }
}

function Register-SmokeUser {
    param([string]$Role)
    $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/register" -Body @{
        email = "conversation-$Role-$unique@example.test"
        username = "conversation-$Role-$unique"
        password = $script:password
    }
    Assert-Status $response 200
    $user = Get-Value $response.Body "user"
    $id = [string](Get-Value $user "id")
    $token = [string](Get-Value $response.Body "accessToken")
    Assert-True (-not [string]::IsNullOrWhiteSpace($id)) "Registration returned no user id."
    Assert-True (-not [string]::IsNullOrWhiteSpace($token)) "Registration returned no access token."
    return [PSCustomObject]@{ Id = $id; Token = $token }
}

function Has-Conversation {
    param($Body, [string]$Id)
    return $null -ne (@($Body) | Where-Object { [string](Get-Value $_ "id") -eq $Id } | Select-Object -First 1)
}

function Get-MemberRole {
    param($Conversation, [string]$UserId)
    $members = @(Get-Value $Conversation "activeMembers")
    $member = $members | Where-Object { [string](Get-Value $_ "userId") -eq $UserId } | Select-Object -First 1
    if ($null -eq $member) { return $null }
    return [string](Get-Value $member "role")
}

try {
    Invoke-SmokeTest "1. Health" {
        Assert-Status (Invoke-ApiRequest -Method "GET" -Path "/api/health") 200
    }

    Invoke-SmokeTest "2. Register four runtime users" {
        $owner = Register-SmokeUser "owner"
        $member = Register-SmokeUser "member"
        $second = Register-SmokeUser "second"
        $outsider = Register-SmokeUser "outsider"
        $script:ownerId, $script:ownerToken = $owner.Id, $owner.Token
        $script:memberId, $script:memberToken = $member.Id, $member.Token
        $script:secondMemberId, $script:secondMemberToken = $second.Id, $second.Token
        $script:outsiderId, $script:outsiderToken = $outsider.Id, $outsider.Token
    }

    Invoke-SmokeTest "3. Search user" {
        $response = Invoke-ApiRequest -Method "GET" -Path "/api/users/search?query=conversation-member-$unique&limit=20" -AccessToken $script:ownerToken
        Assert-Status $response 200
        Assert-True (@($response.Body | Where-Object { [string](Get-Value $_ "id") -eq $script:memberId }).Count -eq 1) "Search did not return the member."
    }

    Invoke-SmokeTest "4. Create direct owner-member" {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/conversations/direct" -AccessToken $script:ownerToken -Body @{ otherUserId = $script:memberId }
        Assert-Status $response 201
        $script:directId = [string](Get-Value $response.Body "id")
        Assert-True (-not [string]::IsNullOrWhiteSpace($script:directId)) "Direct conversation id was empty."
    }

    Invoke-SmokeTest "5. Repeated direct returns same id" {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/conversations/direct" -AccessToken $script:ownerToken -Body @{ otherUserId = $script:memberId }
        Assert-Status $response 200
        Assert-True ([string](Get-Value $response.Body "id") -eq $script:directId) "Repeated direct returned a different id."
    }

    Invoke-SmokeTest "6. Reverse direct returns same id" {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/conversations/direct" -AccessToken $script:memberToken -Body @{ otherUserId = $script:ownerId }
        Assert-Status $response 200
        Assert-True ([string](Get-Value $response.Body "id") -eq $script:directId) "Reverse direct returned a different id."
    }

    Invoke-SmokeTest "7. Both users list direct" {
        $ownerList = Invoke-ApiRequest -Method "GET" -Path "/api/conversations" -AccessToken $script:ownerToken
        $memberList = Invoke-ApiRequest -Method "GET" -Path "/api/conversations" -AccessToken $script:memberToken
        Assert-Status $ownerList 200; Assert-Status $memberList 200
        Assert-True (Has-Conversation $ownerList.Body $script:directId) "Owner list did not include direct."
        Assert-True (Has-Conversation $memberList.Body $script:directId) "Member list did not include direct."
    }

    Invoke-SmokeTest "8. Outsider cannot read direct" {
        Assert-Status (Invoke-ApiRequest -Method "GET" -Path "/api/conversations/$script:directId" -AccessToken $script:outsiderToken) 403
    }

    Invoke-SmokeTest "9. Create group owner and member" {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/conversations/groups" -AccessToken $script:ownerToken -Body @{ title = "Smoke group"; memberUserIds = @($script:memberId) }
        Assert-Status $response 201
        $script:groupId = [string](Get-Value $response.Body "id")
    }

    Invoke-SmokeTest "10. Creator is Owner" {
        $response = Invoke-ApiRequest -Method "GET" -Path "/api/conversations/$script:groupId" -AccessToken $script:ownerToken
        Assert-Status $response 200
        Assert-True ((Get-MemberRole $response.Body $script:ownerId) -eq "Owner") "Creator was not Owner."
    }

    Invoke-SmokeTest "11. Member is Member" {
        $response = Invoke-ApiRequest -Method "GET" -Path "/api/conversations/$script:groupId" -AccessToken $script:memberToken
        Assert-Status $response 200
        Assert-True ((Get-MemberRole $response.Body $script:memberId) -eq "Member") "Member role was incorrect."
    }

    Invoke-SmokeTest "12. Member cannot add second member" {
        Assert-Status (Invoke-ApiRequest -Method "POST" -Path "/api/conversations/$script:groupId/members" -AccessToken $script:memberToken -Body @{ userId = $script:secondMemberId }) 403
    }

    Invoke-SmokeTest "13. Owner adds second member" {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/conversations/$script:groupId/members" -AccessToken $script:ownerToken -Body @{ userId = $script:secondMemberId }
        Assert-Status $response 200
        Assert-True ((Get-MemberRole $response.Body $script:secondMemberId) -eq "Member") "Added user was not an active Member."
    }

    Invoke-SmokeTest "14. Added member can read group" {
        Assert-Status (Invoke-ApiRequest -Method "GET" -Path "/api/conversations/$script:groupId" -AccessToken $script:secondMemberToken) 200
    }

    Invoke-SmokeTest "15. Owner updates title" {
        $response = Invoke-ApiRequest -Method "PATCH" -Path "/api/conversations/$script:groupId/title" -AccessToken $script:ownerToken -Body @{ title = "Updated smoke group" }
        Assert-Status $response 200
        Assert-True ([string](Get-Value $response.Body "title") -eq "Updated smoke group") "Title was not updated."
    }

    Invoke-SmokeTest "16. Owner transfers ownership" {
        Assert-Status (Invoke-ApiRequest -Method "POST" -Path "/api/conversations/$script:groupId/transfer-ownership" -AccessToken $script:ownerToken -Body @{ newOwnerUserId = $script:memberId }) 204
    }

    Invoke-SmokeTest "17. Previous owner loses owner permissions" {
        Assert-Status (Invoke-ApiRequest -Method "PATCH" -Path "/api/conversations/$script:groupId/title" -AccessToken $script:ownerToken -Body @{ title = "Blocked" }) 403
    }

    Invoke-SmokeTest "18. New owner removes second member" {
        Assert-Status (Invoke-ApiRequest -Method "DELETE" -Path "/api/conversations/$script:groupId/members/$script:secondMemberId" -AccessToken $script:memberToken) 204
    }

    Invoke-SmokeTest "19. Removed member cannot read group" {
        Assert-Status (Invoke-ApiRequest -Method "GET" -Path "/api/conversations/$script:groupId" -AccessToken $script:secondMemberToken) 403
    }

    Invoke-SmokeTest "20. Previous owner leaves group" {
        Assert-Status (Invoke-ApiRequest -Method "POST" -Path "/api/conversations/$script:groupId/leave" -AccessToken $script:ownerToken) 204
    }

    Invoke-SmokeTest "21. Current owner cannot leave" {
        Assert-Status (Invoke-ApiRequest -Method "POST" -Path "/api/conversations/$script:groupId/leave" -AccessToken $script:memberToken) 403
    }

    Invoke-SmokeTest "22. Unauthenticated list returns 401" {
        Assert-Status (Invoke-ApiRequest -Method "GET" -Path "/api/conversations") 401
    }

    Write-Host "Smoke-test summary: PASS=$script:passed FAIL=$script:failed TOTAL=$($script:passed + $script:failed)"
    if ($script:failed -eq 0) { $exitCode = 0 }
}
catch {
    $script:failed++
    Write-Host "[FAIL] Smoke-test execution - $(Protect-SensitiveText $_.Exception.Message)"
    Write-Host "Smoke-test summary: PASS=$script:passed FAIL=$script:failed TOTAL=$($script:passed + $script:failed)"
}
finally {
    @("password", "ownerToken", "memberToken", "secondMemberToken", "outsiderToken") |
        ForEach-Object { Remove-Variable -Name $_ -Scope Script -ErrorAction SilentlyContinue }
}

exit $exitCode
