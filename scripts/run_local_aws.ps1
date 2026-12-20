#requires -Version 5.1
<#
.SYNOPSIS
Run real local HTTP checks against the DynamoDB-backed Frost Guardian handlers.

.DESCRIPTION
Ensures DynamoDB Local and the local API are running (calls setup_local_aws.ps1 when
needed), then creates a field in DynamoDB, reads/updates it, runs the scheduled Lambda
handler through the local API, triggers a dev-only forced reminder check, and verifies
the notification feed and saved risk evaluation.

SAM local invoke/start-api are NOT run here when Docker is unavailable. The script
reports that limitation clearly and exits with a non-zero code on any failed check.

.PARAMETER Port
Local API port. Default 3100, matching setup_local_aws.ps1.

.PARAMETER SkipSetup
Assume DynamoDB Local and the local API are already running. Fail clearly if they are not.

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run_local_aws.ps1
#>
param(
    [int]$Port = 3100,
    [switch]$SkipSetup
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$BaseUrl = "http://127.0.0.1:$Port"
$Endpoint = "http://127.0.0.1:4566"
$FieldsTable = "frost-guardian-fields-dev"
$StateTable = "frost-guardian-state-dev"
$Python = Join-Path $Root ".venv\Scripts\python.exe"
$DdbDir = Join-Path $Root ".local\dynamodb-local"
$DdbData = Join-Path $Root ".local\dynamodb-data"
$DdbProbePath = Join-Path $env:TEMP "frost-guardian-ddb-probe-$PID.py"
$script:DdbLastError = ""

function Write-Step([string]$Message) {
    Write-Host "[local-aws-check] $Message"
}

function Fail([string]$Message, [int]$Code = 1) {
    if ($DdbProbePath -and (Test-Path $DdbProbePath)) {
        Remove-Item -Force $DdbProbePath -ErrorAction SilentlyContinue
    }
    Write-Host "[local-aws-check] ERROR: $Message" -ForegroundColor Red
    exit $Code
}

function Get-ListenerInfo([int]$LocalPort) {
    $connection = Get-NetTCPConnection -State Listen -LocalPort $LocalPort -ErrorAction SilentlyContinue |
        Select-Object -First 1
    if (-not $connection) {
        return $null
    }
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($connection.OwningProcess)" `
        -ErrorAction SilentlyContinue
    return [pscustomobject]@{
        PID = $connection.OwningProcess
        Name = $process.Name
        CommandLine = $process.CommandLine
    }
}

function Write-StartupErrors([string]$StdoutPath, [string]$StderrPath) {
    foreach ($path in @($StdoutPath, $StderrPath)) {
        if (Test-Path $path) {
            Write-Host "[local-aws-check] Startup log ($path):"
            Get-Content $path -Tail 20 | Write-Host
        }
    }
}

function Test-DynamoDbReady {
    $output = & $Python $DdbProbePath 2>&1
    $probeExit = $LASTEXITCODE
    if ($probeExit -ne 0) {
        $script:DdbLastError = ($output | Out-String).Trim()
        return $false
    }
    try {
        $result = (($output | Out-String).Trim() | ConvertFrom-Json)
        $script:DdbTableNames = @($result.TableNames)
        $script:DdbLastError = ""
        return $true
    }
    catch {
        $script:DdbLastError = "Could not parse boto3 list_tables response: $($_.Exception.Message)"
        return $false
    }
}

function Test-TcpPort([int]$TcpPort) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $task = $client.ConnectAsync("127.0.0.1", $TcpPort)
        if ($task.Wait(500)) {
            return $client.Connected
        }
        return $false
    }
    catch {
        return $false
    }
    finally {
        $client.Dispose()
    }
}

function Post-Json([string]$Path, $Body, [hashtable]$Headers = @{}) {
    $json = $Body | ConvertTo-Json -Depth 12 -Compress
    if ($Headers.Count -gt 0) {
        return Invoke-RestMethod -Method Post -Uri "$BaseUrl$Path" -ContentType "application/json" -Body $json -Headers $Headers -TimeoutSec 30
    }
    return Invoke-RestMethod -Method Post -Uri "$BaseUrl$Path" -ContentType "application/json" -Body $json -TimeoutSec 30
}

function Patch-Json([string]$Path, $Body, [hashtable]$Headers = @{}) {
    $json = $Body | ConvertTo-Json -Depth 12 -Compress
    if ($Headers.Count -gt 0) {
        return Invoke-RestMethod -Method Patch -Uri "$BaseUrl$Path" -ContentType "application/json" -Body $json -Headers $Headers -TimeoutSec 30
    }
    return Invoke-RestMethod -Method Patch -Uri "$BaseUrl$Path" -ContentType "application/json" -Body $json -TimeoutSec 30
}

# ---------- DynamoDB Local readiness ----------
if (-not (Test-Path $Python)) {
    Fail "Project Python was not found at $Python."
}
if (-not (Test-Path $DdbData -PathType Container)) {
    Fail "Existing DynamoDB data directory was not found: $DdbData. It will not be created or replaced."
}

$env:FG_DYNAMODB_ENDPOINT = $Endpoint
$env:AWS_ENDPOINT_URL_DYNAMODB = $Endpoint
$env:AWS_DEFAULT_REGION = "us-east-1"
$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:FG_FIELDS_TABLE = $FieldsTable
$env:FG_STATE_TABLE = $StateTable
$env:FG_USERS_TABLE = ""
$env:FG_NOTIFY_CHANNEL = "outbox"
$env:FG_LOCAL_DIR = Join-Path $Root ".local\fg-aws"
$env:FG_AUTH_SECRET = [Guid]::NewGuid().ToString("N") + [Guid]::NewGuid().ToString("N")
$env:FG_MODE = "local"
$env:FG_LOCAL_API_PORT = "$Port"
$env:FG_ENABLE_DEV_ENDPOINTS = "true"

@'
import json
import os
import sys

import boto3
from botocore.config import Config

try:
    client = boto3.client(
        "dynamodb",
        endpoint_url=os.environ["FG_DYNAMODB_ENDPOINT"],
        region_name=os.environ["AWS_DEFAULT_REGION"],
        aws_access_key_id=os.environ["AWS_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["AWS_SECRET_ACCESS_KEY"],
        config=Config(
            connect_timeout=2,
            read_timeout=5,
            retries={"total_max_attempts": 1},
        ),
    )
    print(json.dumps(client.list_tables()))
except Exception as exc:
    print(f"{type(exc).__name__}: {exc}", file=sys.stderr)
    sys.exit(1)
'@ | Set-Content -Path $DdbProbePath -Encoding UTF8

$ddbListener = Get-ListenerInfo 4566
$ddbProc = $null
if ($ddbListener) {
    Write-Step "Reusing port 4566 listener PID $($ddbListener.PID) ($($ddbListener.Name)); no duplicate will be started."
}
else {
    $java = Get-Command java -ErrorAction SilentlyContinue
    $javaPath = if ($java) { $java.Source } else { "C:\Program Files\Eclipse Adoptium\jdk-21.0.8.9-hotspot\bin\java.exe" }
    $ddbJar = Join-Path $DdbDir "DynamoDBLocal.jar"
    if (-not (Test-Path $javaPath)) {
        Fail "Java was not found; DynamoDB Local cannot be started."
    }
    if (-not (Test-Path $ddbJar)) {
        Fail "DynamoDB Local jar was not found at $ddbJar."
    }
    $ddbOut = Join-Path $Root ".local\dynamodb-local-startup.out.log"
    $ddbErr = Join-Path $Root ".local\dynamodb-local-startup.err.log"
    Write-Step "Starting DynamoDB Local using existing data directory $DdbData."
    $ddbProc = Start-Process -FilePath $javaPath `
        -ArgumentList @("-Djava.library.path=./DynamoDBLocal_lib", "-jar", "DynamoDBLocal.jar",
            "-sharedDb", "-port", "4566", "-dbPath", $DdbData) `
        -WorkingDirectory $DdbDir -RedirectStandardOutput $ddbOut -RedirectStandardError $ddbErr `
        -PassThru -WindowStyle Hidden
    Write-Step "Started Java PID $($ddbProc.Id)."
}

$ddbDeadline = (Get-Date).AddSeconds(90)
$ddbReady = $false
while ((Get-Date) -lt $ddbDeadline) {
    if (Test-DynamoDbReady) {
        $missingTables = @(@($FieldsTable, $StateTable) | Where-Object { $_ -notin $script:DdbTableNames })
        if ($missingTables.Count -eq 0) {
            $ddbReady = $true
            break
        }
        $script:DdbLastError = "boto3 list_tables succeeded but expected tables are missing: $($missingTables -join ', ')"
        break
    }
    if ($ddbProc) {
        $ddbProc.Refresh()
        if ($ddbProc.HasExited) {
            Write-StartupErrors $ddbOut $ddbErr
            Fail "DynamoDB Local Java PID $($ddbProc.Id) exited with code $($ddbProc.ExitCode). boto3 list_tables error: $script:DdbLastError"
        }
    }
    Start-Sleep -Milliseconds 500
}
if (-not $ddbReady) {
    if ($ddbProc) {
        $ddbProc.Refresh()
        if ($ddbProc.HasExited) {
            $javaStatus = "Java PID $($ddbProc.Id) exited with code $($ddbProc.ExitCode)."
            Write-StartupErrors $ddbOut $ddbErr
        }
        else {
            $javaStatus = "Java PID $($ddbProc.Id) is still alive but DynamoDB did not become ready."
        }
    }
    else {
        $javaStatus = "Existing listener PID $($ddbListener.PID) ($($ddbListener.Name)) remains in place."
    }
    Fail "DynamoDB readiness failed within 90 seconds. $javaStatus boto3 list_tables: $script:DdbLastError"
}
Write-Step "PASS DynamoDB readiness: boto3 list_tables found $($script:DdbTableNames -join ', ')."
Remove-Item -Force $DdbProbePath -ErrorAction SilentlyContinue

# ---------- Local API readiness ----------
$apiListener = Get-ListenerInfo $Port
$apiProc = $null
if ($apiListener) {
    Write-Step "Reusing port $Port listener PID $($apiListener.PID) ($($apiListener.Name)); no duplicate will be started."
}
else {
    $apiOut = Join-Path $Root ".local\local-api-startup.out.log"
    $apiErr = Join-Path $Root ".local\local-api-startup.err.log"
    Write-Step "Starting the local API after DynamoDB readiness succeeded."
    $apiProc = Start-Process -FilePath $Python -ArgumentList @("scripts\local_api.py") `
        -WorkingDirectory $Root -RedirectStandardOutput $apiOut -RedirectStandardError $apiErr `
        -PassThru -WindowStyle Hidden
    Write-Step "Started Python API PID $($apiProc.Id)."
}

$apiDeadline = (Get-Date).AddSeconds(30)
$apiReady = $false
$apiLastError = ""
while ((Get-Date) -lt $apiDeadline) {
    try {
        $health = Invoke-RestMethod -Method Get -Uri "$BaseUrl/forecast?lat=26.2&lon=78.1&hours=1&scenario=frost" -TimeoutSec 1
        if ($health.source -eq "demo:frost" -and $health.hours.Count -gt 0) {
            $apiReady = $true
            break
        }
        $apiLastError = "API returned an unexpected forecast response."
    }
    catch {
        $apiLastError = $_.Exception.Message
    }
    if ($apiProc) {
        $apiProc.Refresh()
        if ($apiProc.HasExited) {
            Write-StartupErrors $apiOut $apiErr
            Fail "Local API Python PID $($apiProc.Id) exited with code $($apiProc.ExitCode): $apiLastError"
        }
    }
    Start-Sleep -Milliseconds 500
}
if (-not $apiReady) {
    if ($apiProc) {
        $apiProc.Refresh()
        if ($apiProc.HasExited) {
            $apiStatus = "Python PID $($apiProc.Id) exited with code $($apiProc.ExitCode)."
            Write-StartupErrors $apiOut $apiErr
        }
        else {
            $apiStatus = "Python PID $($apiProc.Id) is still alive but API readiness failed."
        }
    }
    else {
        $apiStatus = "Existing listener PID $($apiListener.PID) ($($apiListener.Name)) remains in place."
    }
    Fail "Local API readiness failed within 30 seconds on port $Port. $apiStatus Error: $apiLastError"
}
Write-Step "PASS API readiness on port $Port; forecast endpoint returned demo data."

try {
    $verifySuffix = [Guid]::NewGuid().ToString("N").Substring(0, 12)
    $mobileSuffix = Get-Random -Minimum 10000000 -Maximum 99999999
    $signup = Post-Json "/auth/signup" @{
        name = "Local AWS Verify $verifySuffix"
        email = "local-verify-$verifySuffix@example.test"
        mobile = "98$mobileSuffix"
        password = [Guid]::NewGuid().ToString("N")
    }
    if (-not $signup.token) {
        throw "local verification user signup did not return a token"
    }
    $authHeaders = @{ Authorization = "Bearer $($signup.token)" }
    Write-Step "PASS local authentication: created a temporary verification user"

    # 1. Successful forecast request.
    $forecast = Invoke-RestMethod -Method Get -Uri "$BaseUrl/forecast?lat=26.2183&lon=78.1828&hours=3&scenario=frost" -TimeoutSec 15
    if ($forecast.source -ne "demo:frost" -or $forecast.hours.Count -lt 1) {
        throw "unexpected forecast response"
    }
    Write-Step "PASS forecast handler: source=$($forecast.source), hours=$($forecast.hours.Count)"

    # 2. Error case: invalid field must return HTTP 400.
    $badStatus = 0
    try {
        Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$BaseUrl/fields" -ContentType "application/json" `
            -Body '{"crop":"mustard"}' -Headers $authHeaders -TimeoutSec 15 | Out-Null
        $badStatus = 200
    }
    catch {
        $resp = $_.Exception.Response
        if ($resp) {
            $badStatus = [int]$resp.StatusCode
        }
    }
    if ($badStatus -ne 400) {
        throw "invalid field returned HTTP $badStatus, expected 400"
    }
    Write-Step "PASS error handling: invalid field returned HTTP 400"

    # 2b. Missing field must return HTTP 404.
    $missingStatus = 0
    try {
        Invoke-RestMethod -Method Get -Uri "$BaseUrl/fields/doesnotexist" -Headers $authHeaders -TimeoutSec 15 | Out-Null
        $missingStatus = 200
    }
    catch {
        $resp = $_.Exception.Response
        if ($resp) {
            $missingStatus = [int]$resp.StatusCode
        }
    }
    if ($missingStatus -ne 404) {
        throw "missing field returned HTTP $missingStatus, expected 404"
    }
    Write-Step "PASS error handling: missing field returned HTTP 404"

    # 3. Create/read/update a real DynamoDB field.
    $name = "Local AWS Verify " + [Guid]::NewGuid().ToString("N").Substring(0, 8)
    $field = Post-Json "/fields" @{
        name = $name; location_name = "Kanpur"; lat = 26.2183; lon = 78.1828
        crop = "mustard"; stage = "flowering"; child_name = "Asha"; parent_name = "Ravi"; language = "hi"
    } $authHeaders
    if (-not $field.field_id) {
        throw "field create did not return field_id"
    }
    $fieldId = $field.field_id
    Write-Step "PASS DynamoDB create: field_id=$fieldId"

    $fetched = Invoke-RestMethod -Method Get -Uri "$BaseUrl/fields/$fieldId" -Headers $authHeaders -TimeoutSec 15
    if ($fetched.name -ne $name) {
        throw "field read returned unexpected name"
    }
    Write-Step "PASS DynamoDB read: name=$($fetched.name)"

    $updated = Patch-Json "/fields/$fieldId" @{ name = "$name updated"; stage = "pod_filling" } $authHeaders
    if ($updated.stage -ne "pod_filling") {
        throw "field update did not persist stage"
    }
    Write-Step "PASS DynamoDB update: stage=$($updated.stage)"

    # 4. Reminder interval and UTC storage.
    $reminder = Post-Json "/reminders" @{ field_id = $fieldId; interval_hours = 1 } $authHeaders
    $createdAt = [DateTimeOffset]::Parse($reminder.created_at)
    $dueAt = [DateTimeOffset]::Parse($reminder.due_at)
    $deltaSeconds = ($dueAt - $createdAt).TotalSeconds
    if ($reminder.interval_hours -ne 1 -or [Math]::Abs($deltaSeconds - 3600) -gt 2) {
        throw "reminder interval check failed (delta=$deltaSeconds)"
    }
    if ($dueAt.Offset -ne [TimeSpan]::Zero) {
        throw "reminder due_at is not UTC"
    }
    Write-Step "PASS reminder: interval_hours=1, due_at UTC, delta=$([int]$deltaSeconds)s"

    # 5. Scheduled Lambda handler: deterministic frost, duplicate-safe alert.
    $event = @{ phase = "evening"; scenario = "frost" }
    $first = Post-Json "/scheduled/run" $event
    $firstMine = @($first.events | Where-Object { $_.phase -eq "evening" -and $_.field_id -eq $fieldId })
    if ($firstMine.Count -lt 1 -or $firstMine[0].decision -ne "alert") {
        throw "scheduled handler did not evaluate an alert for the new field"
    }
    $second = Post-Json "/scheduled/run" $event
    $secondMine = @($second.events | Where-Object { $_.phase -eq "evening" -and $_.field_id -eq $fieldId })
    if ($secondMine.Count -lt 1 -or $secondMine[0].duplicate -ne $true) {
        throw "scheduled handler duplicate protection did not trigger"
    }
    Write-Step "PASS scheduled handler: alert_id=$($firstMine[0].alert_id), duplicate_on_second_run=$($secondMine[0].duplicate)"

    # 6. Forced reminder check (dev-only endpoint, local API only).
    $reminderRun = Post-Json "/scheduled/reminders" @{ force = $true; scenario = "frost" }
    $reminderMine = @($reminderRun.events | Where-Object { $_.field_id -eq $fieldId })
    if ($reminderMine.Count -lt 1 -or -not $reminderMine[0].notification_id) {
        throw "forced reminder did not create a notification for the new field"
    }
    Write-Step "PASS reminder processing: notification_id=$($reminderMine[0].notification_id)"

    # 7. Saved risk evaluation and notification feed.
    $evaluation = Invoke-RestMethod -Method Get -Uri "$BaseUrl/risk-evaluations/$fieldId" -Headers $authHeaders -TimeoutSec 15
    if (-not $evaluation.evaluation) {
        throw "risk evaluation was not stored"
    }
    Write-Step "PASS risk evaluation stored: decision=$($evaluation.evaluation.decision)"

    $feed = Invoke-RestMethod -Method Get -Uri "$BaseUrl/notifications?field_id=$fieldId" -Headers $authHeaders -TimeoutSec 15
    if ($feed.count -lt 2) {
        throw "expected alert and reminder notification in feed, got $($feed.count)"
    }
    Write-Step "PASS notification feed: count=$($feed.count), unread_count=$($feed.unread_count)"

    # 8. Verify the data is in real DynamoDB Local, not only in the API process.
    $python = Join-Path $Root ".venv\Scripts\python.exe"
    if (Test-Path $python) {
        $env:AWS_ACCESS_KEY_ID = "test"
        $env:AWS_SECRET_ACCESS_KEY = "test"
        $env:AWS_DEFAULT_REGION = "us-east-1"
        Write-Step "Checking DynamoDB direct read: table=$FieldsTable field_id=$fieldId"
        $directCodeFile = Join-Path $env:TEMP "frost-guardian-direct-read-$PID.py"
        @'
import sys

import boto3

client = boto3.client(
    "dynamodb",
    endpoint_url="http://127.0.0.1:4566",
    region_name="us-east-1",
    aws_access_key_id="test",
    aws_secret_access_key="test",
)
response = client.get_item(
    TableName=sys.argv[1],
    Key={"field_id": {"S": sys.argv[2]}},
)
print(response.get("Item", {}).get("field_id", {}).get("S", ""))
'@ | Set-Content -Path $directCodeFile -Encoding UTF8
        $itemOutput = (& $python $directCodeFile $FieldsTable $fieldId 2>&1 | Out-String).Trim()
        Remove-Item -Force $directCodeFile -ErrorAction SilentlyContinue
        if ($itemOutput -ne $fieldId) {
            Write-Host "[local-aws-check] FAIL DynamoDB direct read: returned='$itemOutput', expected='$fieldId'"
            exit 1
        }
        Write-Step "PASS DynamoDB direct read: table=$FieldsTable field_id=$fieldId"
    }
    else {
        Write-Step "SKIP direct aws CLI check: aws not found (REST checks already passed)"
    }

    # 9. Honest Docker/SAM local status.
    $docker = Get-Command docker -ErrorAction SilentlyContinue
    $dockerOk = $false
    if ($docker) {
        & $docker.Source info *> $null
        $dockerOk = ($LASTEXITCODE -eq 0)
    }
    if ($dockerOk) {
        Write-Step "Docker daemon is reachable; sam local invoke/start-api can be tried (not run by this script)."
    }
    else {
        Write-Step "NOTE sam local invoke/start-api not executed: Docker daemon unavailable (see docs\aws-local-setup.md)."
    }
}
catch {
    Fail "Verification failed: $($_.Exception.Message)"
}

Write-Host ""
Write-Step "All local AWS verification checks passed on port $Port."
exit 0
