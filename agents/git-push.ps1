<#
.SYNOPSIS
  Pushes local commits in D:\Antigravity\nepse-ai to GitHub using the logged-in GitHub CLI token.
  Never writes credentials to disk.
#>
$ErrorActionPreference = "Stop"
$Tools = "$env:LOCALAPPDATA\Programs\NepseTools"
$Git = "$Tools\mingit\cmd\git.exe"
$Gh = "$Tools\gh\bin\gh.exe"
$Repo = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

$env:GIT_TERMINAL_PROMPT = "0"
$token = (& $Gh auth token).Trim()
if (-not $token) { throw "Not logged into GitHub CLI. Run gh auth login first." }

$b64 = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("x-access-token:$token"))
& $Git -C $Repo -c "credential.helper=" -c "http.extraHeader=Authorization: Basic $b64" push -u origin main
