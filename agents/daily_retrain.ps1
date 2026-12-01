<#
.SYNOPSIS
  Runs the daily NEPSE AI data refresh, news update, ML model retraining, and signal scan.
  The FastAPI server also runs this automatically every trading day (Sun-Thu 15:25 NPT) via APScheduler,
  or you can run this script directly / via Windows Task Scheduler.
#>
param(
    [int]$MaxStocks = 80
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$ServerDir = Join-Path $Root "server"
$Python = Join-Path $ServerDir ".venv\Scripts\python.exe"

Set-Location $ServerDir
& $Python -m app.selfcheck --retrain --max-stocks $MaxStocks
