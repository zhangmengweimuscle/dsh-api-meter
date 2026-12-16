# Cut a release: bump package.json, verify, commit, tag vX.Y.Z, and publish.
#
# The tag push starts .github/workflows/release.yml, which rebuilds the package
# and attaches dsh-api-meter-<version>.tgz to a GitHub Release.
#
# Usage:
#   pwsh -File tools\release.ps1 -Version 0.1.2
#
# Before running, add the matching "## [0.1.2] - YYYY-MM-DD" section to
# CHANGELOG.md; the script refuses to continue without it.

param(
    [Parameter(Mandatory = $true)]
    [string]$Version
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

if ($Version -notmatch '^\d+\.\d+\.\d+$') {
    throw "Version must be X.Y.Z (got '$Version')"
}

$changelog = Get-Content 'CHANGELOG.md' -Raw
if ($changelog -notmatch [regex]::Escape("## [$Version]")) {
    throw "CHANGELOG.md has no '## [$Version]' section; add it first"
}

$dirty = git status --porcelain
if ($dirty) {
    throw "working tree is not clean:`n$dirty`ncommit or stash first"
}

Write-Host "verifying (typecheck, tests, build, smoke) ..."
& (Join-Path $PSScriptRoot 'verify.ps1')
if ($LASTEXITCODE -ne 0) { throw 'verify failed' }

node -e "const fs=require('fs');const p=JSON.parse(fs.readFileSync('package.json','utf8'));p.version=process.argv[1];fs.writeFileSync('package.json',JSON.stringify(p,null,2)+'\n')" $Version
if ($LASTEXITCODE -ne 0) { throw 'updating package.json failed' }

git add -A
git commit -m "chore(release): v$Version"
if ($LASTEXITCODE -ne 0) { throw 'git commit failed' }
git tag "v$Version"
if ($LASTEXITCODE -ne 0) { throw 'git tag failed' }

& (Join-Path $PSScriptRoot 'publish.ps1')
