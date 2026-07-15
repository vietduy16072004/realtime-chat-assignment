$ErrorActionPreference = 'Stop'
$initialLocation = Get-Location
$repositoryRoot = Split-Path -Parent $PSScriptRoot
$flutter = 'flutter'

if (-not (Get-Command $flutter -ErrorAction SilentlyContinue)) {
    $flutter = 'D:\MyP\DevTools\flutter\bin\flutter.bat'
}

function Invoke-Checked {
    param(
        [Parameter(Mandatory)]
        [scriptblock] $Command,

        [Parameter(Mandatory)]
        [string] $Description
    )

    & $Command
    if ($LASTEXITCODE -ne 0) {
        throw "$Description failed with exit code $LASTEXITCODE."
    }
}

try {
    Set-Location $repositoryRoot
    Invoke-Checked { dotnet restore RealtimeChat.sln } 'dotnet restore'
    Invoke-Checked { dotnet build RealtimeChat.sln --no-restore } 'dotnet build'
    Invoke-Checked { dotnet test RealtimeChat.sln --no-build } 'dotnet test'

    Set-Location (Join-Path $repositoryRoot 'apps\web')
    Invoke-Checked { npm ci } 'npm ci'
    Invoke-Checked { npm run build } 'Angular build'

    Set-Location (Join-Path $repositoryRoot 'apps\mobile')
    Invoke-Checked { & $flutter pub get } 'flutter pub get'
    Invoke-Checked { & $flutter analyze } 'flutter analyze'
    Invoke-Checked { & $flutter test } 'flutter test'
}
finally {
    Set-Location $initialLocation
}
