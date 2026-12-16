# Push this checkout to GitHub.
#
# The first push of the repository also creates the remote branch; pushing the
# v* tags starts the release workflow (.github/workflows/release.yml), which
# verifies the build and attaches the installable dsh-api-meter-<version>.tgz to
# a GitHub Release.
#
# Usage:
#   pwsh -File tools\publish.ps1
#   pwsh -File tools\publish.ps1 -Remote upstream -Url https://github.com/you/dsh-api-meter.git

param(
    [string]$Remote = 'origin',
    [string]$Url = 'https://github.com/zhangmengweimuscle/dsh-api-meter.git'
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

$existing = git remote 2>$null
if ($LASTEXITCODE -ne 0) { throw 'not a git repository' }
if ($existing -notcontains $Remote) {
    git remote add $Remote $Url
    if ($LASTEXITCODE -ne 0) { throw "git remote add $Remote $Url failed" }
    Write-Host "added remote $Remote -> $Url"
}

Write-Host 'pushing main and tags ...'
git push $Remote main --tags
if ($LASTEXITCODE -ne 0) { throw 'git push failed (is GitHub reachable?)' }

Write-Host ''
Write-Host 'pushed. The release for the newest tag appears under:'
Write-Host '  https://github.com/zhangmengweimuscle/dsh-api-meter/releases'
