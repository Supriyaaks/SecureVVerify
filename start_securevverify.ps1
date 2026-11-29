<#
.SYNOPSIS
    Reliable multi-service launcher for SecureVVerify.
.DESCRIPTION
    Starts Person 1 (8000), Person 2 (8001), Person 3 (8002), and the Vite Frontend (5173)
    in dependency order with port conflict checks, health/readiness polling, and file logging.
    Use -Stop to stop only the processes launched by this script.
#>
[CmdletBinding()]
param(
    [switch]$Stop,
    [int]$TimeoutSeconds = 90
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$RootDir = $PSScriptRoot
$LogDir = Join-Path $RootDir 'logs'
$PidFile = Join-Path $LogDir 'pids.json'

if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}

function Get-ListeningPid {
    param([int]$Port)
    $conn = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($null -ne $conn) {
        return [int]$conn.OwningProcess
    }
    return $null
}

function Test-HttpEndpoint {
    param(
        [string]$Url,
        [int]$TimeoutSec = 3
    )
    try {
        $resp = Invoke-WebRequest -Uri $Url -Method Get -UseBasicParsing -TimeoutSec $TimeoutSec -ErrorAction Stop
        return @{
            Ok         = ($resp.StatusCode -eq 200)
            StatusCode = [int]$resp.StatusCode
            Content    = $resp.Content
        }
    }
    catch {
        return @{
            Ok         = $false
            StatusCode = 0
            Content    = ''
            Error      = $_.Exception.Message
        }
    }
}

function Show-LogTail {
    param(
        [string]$ErrLog,
        [string]$OutLog
    )
    if (Test-Path $ErrLog) {
        $errLines = Get-Content -Path $ErrLog -Tail 20 -ErrorAction SilentlyContinue
        if ($errLines) {
            Write-Host "  --- stderr ($ErrLog) ---" -ForegroundColor DarkYellow
            $errLines | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkYellow }
        }
    }
    if (Test-Path $OutLog) {
        $outLines = Get-Content -Path $OutLog -Tail 15 -ErrorAction SilentlyContinue
        if ($outLines) {
            Write-Host "  --- stdout ($OutLog) ---" -ForegroundColor DarkGray
            $outLines | ForEach-Object { Write-Host "  $_" -ForegroundColor DarkGray }
        }
    }
}

function Load-SavedPids {
    if (-not (Test-Path $PidFile)) {
        return @{}
    }
    try {
        $raw = Get-Content -Path $PidFile -Raw -ErrorAction Stop
        $obj = $raw | ConvertFrom-Json
        $map = @{}
        if ($null -ne $obj) {
            foreach ($prop in $obj.PSObject.Properties) {
                $val = $prop.Value
                if ($null -ne $val -and $null -ne $val.PSObject.Properties['pid'] -and $null -ne $val.PSObject.Properties['startTime']) {
                    $parsedPid = 0
                    if ([int]::TryParse([string]$val.pid, [ref]$parsedPid) -and -not [string]::IsNullOrWhiteSpace([string]$val.startTime)) {
                        $map[$prop.Name] = @{
                            pid       = $parsedPid
                            startTime = [string]$val.startTime
                        }
                    }
                }
            }
        }
        return $map
    }
    catch {
        return @{}
    }
}

function Save-LaunchedPids {
    param([hashtable]$PidMap)
    if ($PidMap.Count -eq 0) {
        Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
        return
    }
    $PidMap | ConvertTo-Json -Depth 4 | Set-Content -Path $PidFile -Encoding UTF8
}

function Stop-TrackedProcess {
    param(
        [string]$Name,
        [hashtable]$Record
    )

    if ($null -eq $Record -or -not $Record.ContainsKey('pid') -or -not $Record.ContainsKey('startTime')) {
        Write-Host "  [SKIP] $Name (missing or invalid PID metadata)" -ForegroundColor Yellow
        return
    }

    $procId = 0
    if (-not [int]::TryParse([string]$Record['pid'], [ref]$procId) -or [string]::IsNullOrWhiteSpace([string]$Record['startTime'])) {
        Write-Host "  [SKIP] $Name (invalid PID or StartTime metadata)" -ForegroundColor Yellow
        return
    }

    $savedStartTime = [string]$Record['startTime']
    $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
    if ($null -eq $proc) {
        Write-Host "  [SKIP] $Name (PID $procId already exited)" -ForegroundColor DarkGray
        return
    }

    $actualStartTime = ''
    try {
        $actualStartTime = $proc.StartTime.ToUniversalTime().ToString('o')
    }
    catch {
        Write-Host "  [SKIP] $Name (PID $procId StartTime could not be verified: $($_.Exception.Message))" -ForegroundColor Yellow
        return
    }

    if ($actualStartTime -ne $savedStartTime) {
        Write-Host "  [SKIP] $Name (PID $procId StartTime mismatch - PID reused; refusing to terminate)" -ForegroundColor Yellow
        return
    }

    & taskkill.exe /PID $procId /T /F 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
        Write-Host "  [STOPPED] $Name (PID $procId)" -ForegroundColor Green
    }
    else {
        Write-Host "  [WARN] Failed to stop $Name (PID $procId, taskkill exit code $LASTEXITCODE)" -ForegroundColor Yellow
    }
}

if ($Stop) {
    Write-Host "[SecureVVerify] Stopping launcher-managed processes..." -ForegroundColor Cyan
    $saved = Load-SavedPids
    if ($saved.Count -eq 0) {
        Write-Host "  No valid launcher-managed PIDs recorded in $PidFile." -ForegroundColor Yellow
        exit 0
    }

    foreach ($entry in $saved.GetEnumerator()) {
        Stop-TrackedProcess -Name $entry.Key -Record $entry.Value
    }

    Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
    Write-Host "[SecureVVerify] Shutdown complete." -ForegroundColor Cyan
    exit 0
}

function Start-ServiceProcess {
    param(
        [string]$Name,
        [int]$Port,
        [string]$WorkingDir,
        [string]$FilePath,
        [string[]]$ArgumentList,
        [string]$ProbeUrl,
        [string]$OutLog,
        [string]$ErrLog,
        [hashtable]$LaunchedPids,
        [hashtable]$CurrentRunPids
    )

    if (-not (Test-Path $WorkingDir)) {
        throw "$Name working directory not found: $WorkingDir"
    }

    $existingPid = Get-ListeningPid -Port $Port
    if ($null -ne $existingPid) {
        $probe = Test-HttpEndpoint -Url $ProbeUrl
        if ($probe.Ok) {
            Write-Host "  [OK] $Name is already running and healthy on port $Port (PID $existingPid). Preserving process." -ForegroundColor Green
            return $null
        }
        else {
            throw "$Name cannot start: port $Port is already occupied by PID $existingPid, and $ProbeUrl failed ($($probe.Error))."
        }
    }

    Write-Host "  [START] Launching $Name on port $Port (cwd: $WorkingDir)..." -ForegroundColor Cyan
    $proc = Start-Process -FilePath $FilePath `
        -ArgumentList $ArgumentList `
        -WorkingDirectory $WorkingDir `
        -RedirectStandardOutput $OutLog `
        -RedirectStandardError $ErrLog `
        -WindowStyle Hidden `
        -PassThru

    $startTimeIso = ''
    try {
        $startTimeIso = $proc.StartTime.ToUniversalTime().ToString('o')
    }
    catch {
        $startTimeIso = (Get-Date).ToUniversalTime().ToString('o')
    }

    $record = @{
        pid       = [int]$proc.Id
        startTime = $startTimeIso
    }
    $LaunchedPids[$Name] = $record
    $CurrentRunPids[$Name] = $record
    Save-LaunchedPids -PidMap $LaunchedPids
    return $proc
}

function Wait-ForReadiness {
    param(
        [string]$Name,
        [System.Diagnostics.Process]$Process,
        [string[]]$Urls,
        [int]$TimeoutSec,
        [string]$OutLog,
        [string]$ErrLog
    )

    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        if ($null -ne $Process -and $Process.HasExited) {
            Show-LogTail -ErrLog $ErrLog -OutLog $OutLog
            throw "$Name exited unexpectedly with exit code $($Process.ExitCode) before becoming ready."
        }

        $allOk = $true
        foreach ($url in $Urls) {
            $res = Test-HttpEndpoint -Url $url -TimeoutSec 3
            if (-not $res.Ok) {
                $allOk = $false
                break
            }
        }

        if ($allOk) {
            Write-Host "  [READY] $Name passed: $($Urls -join ', ')" -ForegroundColor Green
            return
        }

        Start-Sleep -Seconds 2
    }

    Show-LogTail -ErrLog $ErrLog -OutLog $OutLog
    throw "$Name timed out after $TimeoutSec seconds waiting for: $($Urls -join ', ')"
}

$launchedPids = Load-SavedPids
$currentRunPids = @{}

try {
    Write-Host "==================================================" -ForegroundColor Cyan
    Write-Host " SecureVVerify - Reliable 4-Service Startup" -ForegroundColor Cyan
    Write-Host "==================================================" -ForegroundColor Cyan

    # Verify Python and npm exist
    $pythonCmd = (Get-Command python -ErrorAction Stop).Source
    $cmdExe = (Get-Command cmd.exe -ErrorAction Stop).Source

    $p1Dir = Join-Path $RootDir 'SVV_Person1'
    $p2Dir = Join-Path $RootDir 'SVV_Person2'
    $p3Dir = Join-Path $RootDir 'SVV_Person3'
    $gwDir = Join-Path $RootDir 'SecureVVerify'
    $feDir = Join-Path $RootDir 'SecureVVerify\frontend'

    # --------------------------------------------------
    # Stage 1: Person 1 (8000) & Person 2 (8001)
    # --------------------------------------------------
    Write-Host "`n[Stage 1/3] Starting Person 1 (ANPR/OCR :8000) and Person 2 (Verification :8001)..." -ForegroundColor White

    $p1Proc = Start-ServiceProcess `
        -Name 'Person1_ANPR' `
        -Port 8000 `
        -WorkingDir $p1Dir `
        -FilePath $pythonCmd `
        -ArgumentList @('-m', 'uvicorn', 'modules.anpr_ocr.anpr_api:app', '--host', '0.0.0.0', '--port', '8000') `
        -ProbeUrl 'http://127.0.0.1:8000/ready' `
        -OutLog (Join-Path $LogDir 'person1.out.log') `
        -ErrLog (Join-Path $LogDir 'person1.err.log') `
        -LaunchedPids $launchedPids `
        -CurrentRunPids $currentRunPids

    $p2Proc = Start-ServiceProcess `
        -Name 'Person2_Verification' `
        -Port 8001 `
        -WorkingDir $p2Dir `
        -FilePath $pythonCmd `
        -ArgumentList @('-m', 'uvicorn', 'app.main:app', '--port', '8001') `
        -ProbeUrl 'http://127.0.0.1:8001/health' `
        -OutLog (Join-Path $LogDir 'person2.out.log') `
        -ErrLog (Join-Path $LogDir 'person2.err.log') `
        -LaunchedPids $launchedPids `
        -CurrentRunPids $currentRunPids

    if ($null -ne $p2Proc) {
        Wait-ForReadiness `
            -Name 'Person 2 (Verification)' `
            -Process $p2Proc `
            -Urls @('http://127.0.0.1:8001/health') `
            -TimeoutSec $TimeoutSeconds `
            -OutLog (Join-Path $LogDir 'person2.out.log') `
            -ErrLog (Join-Path $LogDir 'person2.err.log')
    }

    if ($null -ne $p1Proc) {
        Wait-ForReadiness `
            -Name 'Person 1 (ANPR/OCR)' `
            -Process $p1Proc `
            -Urls @('http://127.0.0.1:8000/health', 'http://127.0.0.1:8000/ready') `
            -TimeoutSec $TimeoutSeconds `
            -OutLog (Join-Path $LogDir 'person1.out.log') `
            -ErrLog (Join-Path $LogDir 'person1.err.log')
    }

    # --------------------------------------------------
    # Stage 2: Person 3 (8002) after Person 2 is healthy
    # --------------------------------------------------
    Write-Host "`n[Stage 2/3] Starting Person 3 (Privacy :8002)..." -ForegroundColor White

    $p3Proc = Start-ServiceProcess `
        -Name 'Person3_Privacy' `
        -Port 8002 `
        -WorkingDir $p3Dir `
        -FilePath $pythonCmd `
        -ArgumentList @('-m', 'uvicorn', 'svv_person3.main:app', '--host', '0.0.0.0', '--port', '8002') `
        -ProbeUrl 'http://127.0.0.1:8002/ready' `
        -OutLog (Join-Path $LogDir 'person3.out.log') `
        -ErrLog (Join-Path $LogDir 'person3.err.log') `
        -LaunchedPids $launchedPids `
        -CurrentRunPids $currentRunPids

    if ($null -ne $p3Proc) {
        Wait-ForReadiness `
            -Name 'Person 3 (Privacy)' `
            -Process $p3Proc `
            -Urls @('http://127.0.0.1:8002/health', 'http://127.0.0.1:8002/ready') `
            -TimeoutSec $TimeoutSeconds `
            -OutLog (Join-Path $LogDir 'person3.out.log') `
            -ErrLog (Join-Path $LogDir 'person3.err.log')
    }

    # --------------------------------------------------
    # Stage 3: Auth, Session & Audit Gateway (8003)
    # --------------------------------------------------
    Write-Host "`n[Stage 3/4] Starting Auth, Session & Audit Gateway (:8003)..." -ForegroundColor White

    $gwProc = Start-ServiceProcess `
        -Name 'Gateway_AuthAudit' `
        -Port 8003 `
        -WorkingDir $gwDir `
        -FilePath $pythonCmd `
        -ArgumentList @('-m', 'uvicorn', 'backend.gateway.main:app', '--host', '127.0.0.1', '--port', '8003') `
        -ProbeUrl 'http://127.0.0.1:8003/health' `
        -OutLog (Join-Path $LogDir 'gateway.out.log') `
        -ErrLog (Join-Path $LogDir 'gateway.err.log') `
        -LaunchedPids $launchedPids `
        -CurrentRunPids $currentRunPids

    if ($null -ne $gwProc) {
        Wait-ForReadiness `
            -Name 'Gateway (Auth & Audit)' `
            -Process $gwProc `
            -Urls @('http://127.0.0.1:8003/health', 'http://127.0.0.1:8003/ready') `
            -TimeoutSec $TimeoutSeconds `
            -OutLog (Join-Path $LogDir 'gateway.out.log') `
            -ErrLog (Join-Path $LogDir 'gateway.err.log')
    }

    # --------------------------------------------------
    # Stage 4: Vite Frontend (5173)
    # --------------------------------------------------
    Write-Host "`n[Stage 4/4] Starting SecureVVerify Vite Frontend (:5173)..." -ForegroundColor White

    $feProc = Start-ServiceProcess `
        -Name 'Frontend_Vite' `
        -Port 5173 `
        -WorkingDir $feDir `
        -FilePath $cmdExe `
        -ArgumentList @('/c', 'npm run dev') `
        -ProbeUrl 'http://localhost:5173/' `
        -OutLog (Join-Path $LogDir 'frontend.out.log') `
        -ErrLog (Join-Path $LogDir 'frontend.err.log') `
        -LaunchedPids $launchedPids `
        -CurrentRunPids $currentRunPids

    if ($null -ne $feProc) {
        Wait-ForReadiness `
            -Name 'Frontend (Vite)' `
            -Process $feProc `
            -Urls @('http://localhost:5173/') `
            -TimeoutSec $TimeoutSeconds `
            -OutLog (Join-Path $LogDir 'frontend.out.log') `
            -ErrLog (Join-Path $LogDir 'frontend.err.log')
    }

    Write-Host "`n==================================================" -ForegroundColor Green
    Write-Host " ALL SERVICES READY" -ForegroundColor Green
    Write-Host "   Person 1 (ANPR/OCR)   : http://127.0.0.1:8000" -ForegroundColor Green
    Write-Host "   Person 2 (Verify DB)  : http://127.0.0.1:8001" -ForegroundColor Green
    Write-Host "   Person 3 (Privacy)    : http://127.0.0.1:8002" -ForegroundColor Green
    Write-Host "   Gateway (Auth/Audit)  : http://127.0.0.1:8003" -ForegroundColor Green
    Write-Host "   Frontend (Vite)       : http://localhost:5173" -ForegroundColor Green
    Write-Host "   Logs Directory        : $LogDir" -ForegroundColor DarkGray
    Write-Host "   Stop Launcher Services: .\start_securevverify.ps1 -Stop" -ForegroundColor DarkGray
    Write-Host "==================================================" -ForegroundColor Green
}
catch {
    Write-Host "`n[ERROR] Startup aborted: $($_.Exception.Message)" -ForegroundColor Red
    if ($currentRunPids.Count -gt 0) {
        Write-Host "[CLEANUP] Stopping services launched during this failed run..." -ForegroundColor Yellow
        foreach ($entry in $currentRunPids.GetEnumerator()) {
            Stop-TrackedProcess -Name $entry.Key -Record $entry.Value
            $launchedPids.Remove($entry.Key)
        }
        Save-LaunchedPids -PidMap $launchedPids
    }
    Write-Host "Check logs in: $LogDir" -ForegroundColor Yellow
    exit 1
}
