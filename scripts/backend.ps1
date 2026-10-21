param(
    [ValidateSet('serve', 'migrate', 'seed', 'create-admin', 'select-admin', 'assets-migrate', 'backup', 'restore')]
    [string]$Command = 'serve',
    [string[]]$CommandArguments = @()
)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
$taskGoPath = $env:GO_BIN
if ([string]::IsNullOrWhiteSpace($taskGoPath)) {
    $taskGo = Get-Command go -CommandType Application -ErrorAction SilentlyContinue
    if ($taskGo) { $taskGoPath = $taskGo.Source }
}
if ([string]::IsNullOrWhiteSpace($taskGoPath) -or -not (Test-Path -LiteralPath $taskGoPath -PathType Leaf)) {
    throw 'Set GO_BIN to a preinstalled Go executable or add Go to PATH.'
}
if ([string]::IsNullOrWhiteSpace($env:DATABASE_URL)) {
    throw 'DATABASE_URL is required; configure the database explicitly before starting.'
}
# Configuration is supplied by the calling shell; no database startup or credential file is implicit.
$taskPreviousToolchain = $env:GOTOOLCHAIN
try {
    $env:GOTOOLCHAIN = 'local'
    Push-Location (Join-Path $taskRoot 'backend')
    try {
        & $taskGoPath run -mod=readonly ./cmd/server $Command @CommandArguments
        if ($LASTEXITCODE -ne 0) { throw "Backend command failed: $Command" }
    } finally { Pop-Location }
} finally {
    [Environment]::SetEnvironmentVariable('GOTOOLCHAIN', $taskPreviousToolchain)
}
