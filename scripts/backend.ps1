param(
    [ValidateSet('serve', 'migrate', 'seed', 'create-admin')]
    [string]$Command = 'serve',
    [switch]$Local,
    [string]$PublicOrigin = 'http://localhost:5180'
)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
$taskGo = Get-Command go -ErrorAction SilentlyContinue
$taskGoPath = if ($taskGo) { $taskGo.Source } else { Join-Path $taskRoot '.tools/go/bin/go.exe' }
if (-not (Test-Path -LiteralPath $taskGoPath)) { throw 'Go is required. Install Go 1.26 or later, or use the local .tools/go toolchain.' }
$taskNames = @('DATABASE_URL', 'PUBLIC_ORIGIN', 'HTTP_ADDR', 'PORT', 'COOKIE_SECURE', 'REGISTRATION_OPEN', 'TRUSTED_PROXIES', 'APP_ROOT', 'UPLOAD_DIR')
$taskPrevious = @{}
foreach ($taskName in $taskNames) { $taskPrevious[$taskName] = [Environment]::GetEnvironmentVariable($taskName) }
try {
    if ($Local) {
        $taskProfilePath = Join-Path $taskRoot '.tools/dev-db.json'
        if (-not (Test-Path -LiteralPath $taskProfilePath)) { throw 'The local database profile is not available. Configure DATABASE_URL and omit -Local.' }
        $taskProfile = Get-Content -LiteralPath $taskProfilePath -Raw | ConvertFrom-Json
        $taskPgCtl = Join-Path $taskProfile.root 'bin/pg_ctl.exe'
        $taskData = Join-Path $taskProfile.root 'data'
        & $taskPgCtl -D $taskData status *> $null
        if ($LASTEXITCODE -ne 0) {
            & $taskPgCtl -D $taskData -l (Join-Path $taskProfile.root 'server.log') -o "-h 127.0.0.1 -p $([int]$taskProfile.port)" -w start
            if ($LASTEXITCODE -ne 0) { throw 'Local PostgreSQL did not start.' }
        }
        $taskPassword = Get-Content -LiteralPath $taskProfile.passwordFile -Raw
        $env:DATABASE_URL = "postgres://mrs_test:$taskPassword@127.0.0.1:$([int]$taskProfile.port)/mrs_dev?sslmode=disable"
        $env:PUBLIC_ORIGIN = $PublicOrigin
        $env:HTTP_ADDR = '127.0.0.1:8080'
        $env:COOKIE_SECURE = 'false'
        $env:PORT = '8080'
        $env:REGISTRATION_OPEN = 'true'
        $env:TRUSTED_PROXIES = '127.0.0.1/32'
        $env:APP_ROOT = $taskRoot
        $env:UPLOAD_DIR = 'data/uploads'
    }
    Push-Location (Join-Path $taskRoot 'backend')
    try {
        & $taskGoPath run ./cmd/server $Command
        if ($LASTEXITCODE -ne 0) { throw "Backend command failed: $Command" }
    } finally { Pop-Location }
} finally {
    foreach ($taskName in $taskNames) { [Environment]::SetEnvironmentVariable($taskName, $taskPrevious[$taskName]) }
}
