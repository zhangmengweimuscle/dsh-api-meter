# Local verification used by tools\release.ps1.
# Runs the same commands as the CI workflow.

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

# Resolve pnpm.cmd first: on Windows the bare `pnpm` name may hit pnpm.ps1,
# which a restricted execution policy refuses to load.
$pnpm = Get-Command pnpm.cmd -ErrorAction SilentlyContinue
if ($null -eq $pnpm) { $pnpm = Get-Command pnpm -ErrorAction SilentlyContinue }
if ($null -eq $pnpm) { throw 'pnpm was not found on PATH' }

foreach ($script in @('typecheck', 'test', 'build', 'smoke')) {
    Write-Host "== pnpm run $script"
    & $pnpm.Source run $script
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
