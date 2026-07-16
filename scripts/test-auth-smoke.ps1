param(
    [string]$BaseUrl = "http://localhost:5157"
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$script:passed = 0
$script:failed = 0
$script:testPassword = "SmokeA1-$([Guid]::NewGuid().ToString('N'))"
$script:wrongPassword = "WrongA1-$([Guid]::NewGuid().ToString('N'))"
$script:registerAccessToken = $null
$script:registerRefreshToken = $null
$script:emailLoginAccessToken = $null
$script:emailLoginRefreshToken = $null
$script:usernameLoginAccessToken = $null
$script:usernameLoginRefreshToken = $null
$script:rotatedAccessToken = $null
$script:rotatedRefreshToken = $null
$exitCode = 1

$unique = [Guid]::NewGuid().ToString("N")
$testEmail = "auth-smoke-$unique@example.test"
$testUsername = "auth-smoke-$unique"
$baseAddress = $BaseUrl.TrimEnd("/")

function Protect-SensitiveText {
    param([string]$Text)

    if ([string]::IsNullOrEmpty($Text)) {
        return $Text
    }

    $protected = $Text
    $sensitiveValues = @(
        $script:testPassword,
        $script:wrongPassword,
        $script:registerAccessToken,
        $script:registerRefreshToken,
        $script:emailLoginAccessToken,
        $script:emailLoginRefreshToken,
        $script:usernameLoginAccessToken,
        $script:usernameLoginRefreshToken,
        $script:rotatedAccessToken,
        $script:rotatedRefreshToken
    )

    foreach ($value in $sensitiveValues) {
        if (-not [string]::IsNullOrEmpty([string]$value)) {
            $protected = $protected.Replace([string]$value, "[REDACTED]")
        }
    }

    return $protected
}

function ConvertFrom-JsonSafely {
    param([string]$Content)

    if ([string]::IsNullOrWhiteSpace($Content)) {
        return $null
    }

    try {
        return $Content | ConvertFrom-Json
    }
    catch {
        return $null
    }
}

function Get-ResponseContent {
    param($Response)

    if ($null -eq $Response) {
        return ""
    }

    $contentProperty = $Response.PSObject.Properties["Content"]
    if ($null -ne $contentProperty -and $null -ne $contentProperty.Value) {
        $readMethod = $contentProperty.Value.PSObject.Methods["ReadAsStringAsync"]
        if ($null -ne $readMethod) {
            return $contentProperty.Value.ReadAsStringAsync().GetAwaiter().GetResult()
        }
    }

    $stream = $Response.GetResponseStream()
    if ($null -eq $stream) {
        return ""
    }

    $reader = New-Object System.IO.StreamReader($stream)
    try {
        return $reader.ReadToEnd()
    }
    finally {
        $reader.Dispose()
        $stream.Dispose()
    }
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
            Body = ConvertFrom-JsonSafely -Content ([string]$response.Content)
        }
    }
    catch {
        $errorResponse = $_.Exception.Response
        if ($null -eq $errorResponse) {
            $safeMessage = Protect-SensitiveText -Text $_.Exception.Message
            throw "HTTP request could not be completed: $safeMessage"
        }

        $content = Get-ResponseContent -Response $errorResponse
        return [PSCustomObject]@{
            StatusCode = [int]$errorResponse.StatusCode
            Body = ConvertFrom-JsonSafely -Content $content
        }
    }
}

function Get-PropertyValue {
    param(
        $Object,
        [Parameter(Mandatory = $true)][string]$Name
    )

    if ($null -eq $Object) {
        return $null
    }

    $property = $Object.PSObject.Properties[$Name]
    if ($null -eq $property) {
        return $null
    }

    return $property.Value
}

function Get-SafeProblemSummary {
    param($Response)

    if ($null -eq $Response -or $null -eq $Response.Body) {
        return ""
    }

    $title = Protect-SensitiveText -Text ([string](Get-PropertyValue -Object $Response.Body -Name "title"))
    $detail = Protect-SensitiveText -Text ([string](Get-PropertyValue -Object $Response.Body -Name "detail"))
    $parts = @()
    if (-not [string]::IsNullOrWhiteSpace($title)) {
        $parts += "title=$title"
    }
    if (-not [string]::IsNullOrWhiteSpace($detail)) {
        $parts += "detail=$detail"
    }

    if ($parts.Count -eq 0) {
        return ""
    }

    return "; ProblemDetails: $($parts -join '; ')"
}

function Assert-Status {
    param(
        $Response,
        [Parameter(Mandatory = $true)][int]$Expected
    )

    if ($Response.StatusCode -ne $Expected) {
        $problem = Get-SafeProblemSummary -Response $Response
        throw "Expected HTTP $Expected but received HTTP $($Response.StatusCode)$problem"
    }
}

function Assert-True {
    param(
        [bool]$Condition,
        [Parameter(Mandatory = $true)][string]$Message
    )

    if (-not $Condition) {
        throw $Message
    }
}

function Invoke-SmokeTest {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][scriptblock]$Action
    )

    try {
        $safeResult = & $Action
        $script:passed++
        if ([string]::IsNullOrWhiteSpace([string]$safeResult)) {
            Write-Host "[PASS] $Name"
        }
        else {
            Write-Host "[PASS] $Name - $safeResult"
        }
    }
    catch {
        $script:failed++
        $safeMessage = Protect-SensitiveText -Text $_.Exception.Message
        Write-Host "[FAIL] $Name - $safeMessage"
    }
}

try {
    Invoke-SmokeTest -Name "1. Health" -Action {
        $response = Invoke-ApiRequest -Method "GET" -Path "/api/health"
        Assert-Status -Response $response -Expected 200
        $status = Get-PropertyValue -Object $response.Body -Name "status"
        Assert-True -Condition ($status -eq "ok") -Message "Health status was not 'ok'."
        "HTTP 200"
    }

    Invoke-SmokeTest -Name "2. Register" -Action {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/register" -Body @{
            email = $testEmail
            username = $testUsername
            password = $script:testPassword
        }
        Assert-Status -Response $response -Expected 200
        $user = Get-PropertyValue -Object $response.Body -Name "user"
        $userId = [string](Get-PropertyValue -Object $user -Name "id")
        $status = [string](Get-PropertyValue -Object $user -Name "status")
        $script:registerAccessToken = [string](Get-PropertyValue -Object $response.Body -Name "accessToken")
        $script:registerRefreshToken = [string](Get-PropertyValue -Object $response.Body -Name "refreshToken")
        Assert-True -Condition (-not [string]::IsNullOrWhiteSpace($userId)) -Message "Registered user id was empty."
        Assert-True -Condition ($status -eq "Active") -Message "Registered user status was not Active."
        Assert-True -Condition (-not [string]::IsNullOrWhiteSpace($script:registerAccessToken)) -Message "Access token was empty."
        Assert-True -Condition (-not [string]::IsNullOrWhiteSpace($script:registerRefreshToken)) -Message "Refresh token was empty."
        "HTTP 200; user=$userId; email=$testEmail; username=$testUsername"
    }

    Invoke-SmokeTest -Name "3. Current user after register" -Action {
        $response = Invoke-ApiRequest -Method "GET" -Path "/api/auth/me" -AccessToken $script:registerAccessToken
        Assert-Status -Response $response -Expected 200
        Assert-True -Condition (([string](Get-PropertyValue $response.Body "email")) -eq $testEmail) -Message "Current-user email did not match."
        Assert-True -Condition (([string](Get-PropertyValue $response.Body "username")) -eq $testUsername) -Message "Current-user username did not match."
        "HTTP 200"
    }

    Invoke-SmokeTest -Name "4. Login with email" -Action {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/login" -Body @{
            login = $testEmail
            password = $script:testPassword
        }
        Assert-Status -Response $response -Expected 200
        $user = Get-PropertyValue $response.Body "user"
        Assert-True -Condition (([string](Get-PropertyValue $user "email")) -eq $testEmail) -Message "Login returned the wrong user."
        $script:emailLoginAccessToken = [string](Get-PropertyValue $response.Body "accessToken")
        $script:emailLoginRefreshToken = [string](Get-PropertyValue $response.Body "refreshToken")
        Assert-True -Condition (-not [string]::IsNullOrWhiteSpace($script:emailLoginAccessToken)) -Message "Access token was empty."
        Assert-True -Condition (-not [string]::IsNullOrWhiteSpace($script:emailLoginRefreshToken)) -Message "Refresh token was empty."
        "HTTP 200"
    }

    Invoke-SmokeTest -Name "5. Login with username" -Action {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/login" -Body @{
            login = $testUsername
            password = $script:testPassword
        }
        Assert-Status -Response $response -Expected 200
        $user = Get-PropertyValue $response.Body "user"
        Assert-True -Condition (([string](Get-PropertyValue $user "username")) -eq $testUsername) -Message "Login returned the wrong user."
        $script:usernameLoginAccessToken = [string](Get-PropertyValue $response.Body "accessToken")
        $script:usernameLoginRefreshToken = [string](Get-PropertyValue $response.Body "refreshToken")
        Assert-True -Condition (-not [string]::IsNullOrWhiteSpace($script:usernameLoginAccessToken)) -Message "Access token was empty."
        Assert-True -Condition (-not [string]::IsNullOrWhiteSpace($script:usernameLoginRefreshToken)) -Message "Refresh token was empty."
        "HTTP 200"
    }

    Invoke-SmokeTest -Name "6. Reject wrong password" -Action {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/login" -Body @{
            login = $testEmail
            password = $script:wrongPassword
        }
        Assert-Status -Response $response -Expected 401
        $detail = [string](Get-PropertyValue $response.Body "detail")
        Assert-True -Condition ($detail -eq "Invalid login or password.") -Message "Authentication error was not generic."
        "HTTP 401"
    }

    Invoke-SmokeTest -Name "7. Reject duplicate email" -Action {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/register" -Body @{
            email = $testEmail
            username = "duplicate-email-$unique"
            password = $script:testPassword
        }
        Assert-Status -Response $response -Expected 409
        "HTTP 409"
    }

    Invoke-SmokeTest -Name "8. Reject duplicate username" -Action {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/register" -Body @{
            email = "duplicate-username-$unique@example.test"
            username = $testUsername
            password = $script:testPassword
        }
        Assert-Status -Response $response -Expected 409
        "HTTP 409"
    }

    Invoke-SmokeTest -Name "9. Refresh-token rotation" -Action {
        $oldRefreshToken = $script:usernameLoginRefreshToken
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/refresh" -Body @{
            refreshToken = $oldRefreshToken
        }
        Assert-Status -Response $response -Expected 200
        $script:rotatedAccessToken = [string](Get-PropertyValue $response.Body "accessToken")
        $script:rotatedRefreshToken = [string](Get-PropertyValue $response.Body "refreshToken")
        Assert-True -Condition (-not [string]::IsNullOrWhiteSpace($script:rotatedAccessToken)) -Message "Rotated access token was empty."
        Assert-True -Condition (-not [string]::IsNullOrWhiteSpace($script:rotatedRefreshToken)) -Message "Rotated refresh token was empty."
        Assert-True -Condition ($script:rotatedRefreshToken -ne $oldRefreshToken) -Message "Refresh token was not rotated."
        "HTTP 200"
    }

    Invoke-SmokeTest -Name "10. Reject old refresh token" -Action {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/refresh" -Body @{
            refreshToken = $script:usernameLoginRefreshToken
        }
        Assert-Status -Response $response -Expected 401
        "HTTP 401"
    }

    Invoke-SmokeTest -Name "11. Current user with rotated access token" -Action {
        $response = Invoke-ApiRequest -Method "GET" -Path "/api/auth/me" -AccessToken $script:rotatedAccessToken
        Assert-Status -Response $response -Expected 200
        Assert-True -Condition (([string](Get-PropertyValue $response.Body "email")) -eq $testEmail) -Message "Current-user email did not match."
        Assert-True -Condition (([string](Get-PropertyValue $response.Body "username")) -eq $testUsername) -Message "Current-user username did not match."
        "HTTP 200"
    }

    Invoke-SmokeTest -Name "12. Logout" -Action {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/logout" -Body @{
            refreshToken = $script:rotatedRefreshToken
        }
        Assert-Status -Response $response -Expected 204
        "HTTP 204"
    }

    Invoke-SmokeTest -Name "13. Reject logged-out refresh token" -Action {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/refresh" -Body @{
            refreshToken = $script:rotatedRefreshToken
        }
        Assert-Status -Response $response -Expected 401
        "HTTP 401"
    }

    Invoke-SmokeTest -Name "14. Logout is idempotent" -Action {
        $response = Invoke-ApiRequest -Method "POST" -Path "/api/auth/logout" -Body @{
            refreshToken = $script:rotatedRefreshToken
        }
        Assert-Status -Response $response -Expected 204
        "HTTP 204"
    }

    Invoke-SmokeTest -Name "15. Reject unauthenticated current-user request" -Action {
        $response = Invoke-ApiRequest -Method "GET" -Path "/api/auth/me"
        Assert-Status -Response $response -Expected 401
        "HTTP 401"
    }

    Write-Host "Smoke-test summary: PASS=$script:passed FAIL=$script:failed TOTAL=$($script:passed + $script:failed)"
    if ($script:failed -eq 0) {
        $exitCode = 0
    }
}
catch {
    $script:failed++
    $safeMessage = Protect-SensitiveText -Text $_.Exception.Message
    Write-Host "[FAIL] Smoke-test execution - $safeMessage"
    Write-Host "Smoke-test summary: PASS=$script:passed FAIL=$script:failed TOTAL=$($script:passed + $script:failed)"
}
finally {
    Remove-Variable -Name testPassword -Scope Script -ErrorAction SilentlyContinue
    Remove-Variable -Name wrongPassword -Scope Script -ErrorAction SilentlyContinue
    Remove-Variable -Name registerAccessToken -Scope Script -ErrorAction SilentlyContinue
    Remove-Variable -Name registerRefreshToken -Scope Script -ErrorAction SilentlyContinue
    Remove-Variable -Name emailLoginAccessToken -Scope Script -ErrorAction SilentlyContinue
    Remove-Variable -Name emailLoginRefreshToken -Scope Script -ErrorAction SilentlyContinue
    Remove-Variable -Name usernameLoginAccessToken -Scope Script -ErrorAction SilentlyContinue
    Remove-Variable -Name usernameLoginRefreshToken -Scope Script -ErrorAction SilentlyContinue
    Remove-Variable -Name rotatedAccessToken -Scope Script -ErrorAction SilentlyContinue
    Remove-Variable -Name rotatedRefreshToken -Scope Script -ErrorAction SilentlyContinue
}

exit $exitCode
