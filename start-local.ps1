<#
.SYNOPSIS
  Starts the NEPSE AI server from D:\Antigravity\nepse-ai so it works locally
  and on your home Wi-Fi (including your Android phone).
#>
param(
    [int]$Port = 8000
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ServerDir = Join-Path $Root "server"
$Python = Join-Path $ServerDir ".venv\Scripts\python.exe"

if (-not (Test-Path $Python)) {
    Write-Host "Creating Python virtual environment and installing dependencies..." -ForegroundColor Yellow
    Push-Location $ServerDir
    python -m venv .venv
    & ".\.venv\Scripts\pip.exe" install -r requirements.txt
    Pop-Location
}

$LanIp = (Get-NetIPAddress -AddressFamily IPv4 -InterfaceAlias "*Wi-Fi*","*Ethernet*" -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike "169.254.*" -and $_.IPAddress -ne "127.0.0.1" } |
    Select-Object -First 1 -ExpandProperty IPAddress)

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  NEPSE AI Server Starting..." -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  On this PC   : http://localhost:$Port" -ForegroundColor Green
if ($LanIp) {
    Write-Host "  On your Wi-Fi: http://${LanIp}:$Port  (enter this in Android app Settings)" -ForegroundColor Green
}
Write-Host "  API Docs     : http://localhost:$Port/docs" -ForegroundColor DarkGray
Write-Host "  Press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""

Set-Location $ServerDir
& $Python -m uvicorn app.main:app --host 0.0.0.0 --port $Port
