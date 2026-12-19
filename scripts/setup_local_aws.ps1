#requires -Version 5.1
<#
.SYNOPSIS
Prepare the local AWS stack for Frost Guardian on Windows.

.DESCRIPTION
Checks prerequisites, installs SAM CLI / AWS CLI with winget when missing, prefers a
CLI-only Docker Engine in WSL2, falls back to Java DynamoDB Local when Docker is not
available, creates the real tables, validates/builds the SAM template, and starts the
local API with the DynamoDB-backed handlers.

This script never writes secrets and never modifies .env or existing .local data.
Local AWS credentials are dummy values ("test") and only go to local services.

.PARAMETER Port
Local API port. Default 3100 avoids clashing with the plain JSON local API on 3000.

.PARAMETER RequireDocker
Exit with code 2 if no working Docker daemon is available.

.PARAMETER SkipBuild
Skip sam validate/build.

.EXAMPLE
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\setup_local_aws.ps1
#>
param(
    [int]$Port = 3100,
    [switch]$RequireDocker,
    [switch]$SkipBuild
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$StateDir = Join-Path $Root ".local\aws-local"
$Endpoint = "http://127.0.0.1:4566"
$Region = "us-east-1"
$UsersTable = "frost-guardian-users-dev"
$FieldsTable = "frost-guardian-fields-dev"
$StateTable = "frost-guardian-state-dev"

function Write-Info([string]$Message) {
    Write-Host "[local-aws] $Message"
}

function Fail([string]$Message, [int]$Code = 1) {
    Write-Host "[local-aws] ERROR: $Message" -ForegroundColor Red
    exit $Code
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

function Wait-ForPort([int]$TcpPort, [int]$Seconds = 30) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-TcpPort $TcpPort) {
            return $true
        }
        Start-Sleep -Milliseconds 500
    }
    return $false
}

function Find-CommandPath([string]$Name, [string[]]$Fallbacks = @()) {
    $cmd = Get-Command $Name -ErrorAction SilentlyContinue
    if ($cmd) {
        return $cmd.Source
    }
    foreach ($path in $Fallbacks) {
        if (Test-Path $path) {
            return $path
        }
    }
    return $null
}

function Test-DockerDaemon {
    $docker = Find-CommandPath "docker"
    if (-not $docker) {
        return $false
    }
    & $docker info *> $null
    return ($LASTEXITCODE -eq 0)
}

function Test-Wsl2Ready {
    $wsl = Find-CommandPath "wsl.exe" @("$env:SystemRoot\System32\wsl.exe")
    if (-not $wsl) {
        return $false
    }
    try {
        $output = (& $wsl "--list" "--verbose" 2>&1 | Out-String)
        if ($LASTEXITCODE -ne 0) {
            return $false
        }
        # Real WSL2 output has a VERSION column with 2, not just the usage text.
        return ($output -match "(?m)^\s*\*\s+\S+\s+\S+\s+2\s*$")
    }
    catch {
        return $false
    }
}

New-Item -ItemType Directory -Force -Path $StateDir | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Root ".local") | Out-Null

Write-Info "Repository: $Root"
Write-Info "OS: $([System.Environment]::OSVersion.VersionString)"

# ---------- Python ----------
$venvPython = Join-Path $Root ".venv\Scripts\python.exe"
if (Test-Path $venvPython) {
    $Python = $venvPython
}
else {
    $Python = Find-CommandPath "python"
}
if (-not $Python) {
    Fail "Python was not found. Create the project virtualenv first: pip install -e `".[dev]`"."
}
$pythonVersion = (& $Python --version 2>&1 | Out-String).Trim()
Write-Info "Python detected: $Python ($pythonVersion)"

# ---------- SAM CLI ----------
$Sam = Find-CommandPath "sam" @("C:\Program Files\Amazon\AWSSAMCLI\bin\sam.cmd")
if (-not $Sam) {
    $winget = Find-CommandPath "winget"
    if (-not $winget) {
        Fail "SAM CLI is missing and winget is not available. Install AWS SAM CLI from https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/install-sam-cli.html."
    }
    Write-Info "SAM CLI missing. Installing with winget..."
    & $winget install --id Amazon.SAM-CLI -e --silent --accept-package-agreements --accept-source-agreements --disable-interactivity
    if ($LASTEXITCODE -ne 0) {
        Fail "winget could not install AWS SAM CLI (exit $LASTEXITCODE)."
    }
    $Sam = Find-CommandPath "sam" @("C:\Program Files\Amazon\AWSSAMCLI\bin\sam.cmd")
    if (-not $Sam) {
        Fail "SAM CLI installed but sam.cmd was not found. Open a new terminal and retry."
    }
}
$samVersion = (& $Sam --version 2>&1 | Out-String).Trim()
if ($LASTEXITCODE -ne 0) {
    Fail "SAM CLI found at $Sam but 'sam --version' failed."
}
Write-Info "SAM CLI verified: $samVersion"

# ---------- AWS CLI ----------
$Aws = Find-CommandPath "aws"
if (-not $Aws) {
    $winget = Find-CommandPath "winget"
    if ($winget) {
        Write-Info "AWS CLI missing. Installing with winget..."
        & $winget install --id Amazon.AWSCLI -e --silent --accept-package-agreements --accept-source-agreements --disable-interactivity
    }
    $Aws = Find-CommandPath "aws"
    if (-not $Aws) {
        Fail "AWS CLI is missing. Install it with: winget install --id Amazon.AWSCLI -e"
    }
}
$awsVersion = (& $Aws --version 2>&1 | Out-String).Trim()
Write-Info "AWS CLI verified: $awsVersion"

# ---------- Docker / WSL2 ----------
$dockerAvailable = Test-DockerDaemon
if ($dockerAvailable) {
    Write-Info "Docker daemon: reachable."
}
else {
    $wslReady = Test-Wsl2Ready
    Write-Info "Docker daemon: NOT available."
    if ($wslReady) {
        Write-Info "WSL2 is present, but no Docker daemon is reachable from Windows."
    }
    else {
        Write-Info "WSL2: not ready (missing distribution/features or administrator rights)."
    }
    Write-Info "Decision: keep the CLI-only WSL2 Docker Engine plan; do not install Docker Desktop."
    Write-Info "Manual prerequisite (needs Administrator and a restart):"
    Write-Info "  1. Run in an Administrator PowerShell: wsl --install --no-distribution"
    Write-Info "  2. Restart Windows."
    Write-Info "  3. Install a WSL2 distro, then Docker Engine inside it; see docs\aws-local-setup.md."
    Write-Info "Until then: SAM local invoke/start-api remain blocked; DynamoDB Local (Java) is used below."
    if ($RequireDocker) {
        Fail "Docker daemon is required (-RequireDocker). Enable WSL2/Docker Engine first." 2
    }
}

# ---------- DynamoDB Local ----------
New-Item -ItemType Directory -Force -Path (Join-Path $Root ".local\dynamodb-local") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Root ".local\dynamodb-data") | Out-Null
$DdbDir = Join-Path $Root ".local\dynamodb-local"
$DdbData = Join-Path $Root ".local\dynamodb-data"
$DdbJar = Join-Path $DdbDir "DynamoDBLocal.jar"

if (Test-TcpPort 4566) {
    Write-Info "DynamoDB Local endpoint already reachable: $Endpoint"
}
else {
    $Java = Find-CommandPath "java"
    if (-not $Java) {
        Fail "Java 17+ is required for the lightweight DynamoDB Local fallback. Install it with winget install --id EclipseAdoptium.Temurin.21.JDK -e."
    }
    $javaVersion = (& $Java -version 2>&1 | Out-String).Trim()
    Write-Info "Java detected: $javaVersion"

    if (-not (Test-Path $DdbJar)) {
        Write-Info "Downloading DynamoDB Local from the official AWS URL..."
        $tarPath = Join-Path $Root ".local\dynamodb-local.tar.gz"
        try {
            Invoke-WebRequest -UseBasicParsing -Uri "https://s3.us-west-2.amazonaws.com/dynamodb-local/dynamodb_local_latest.tar.gz" -OutFile $tarPath
            & tar -xzf $tarPath -C $DdbDir
            if ($LASTEXITCODE -ne 0) {
                Fail "Could not extract DynamoDB Local archive."
            }
            Remove-Item -Force $tarPath -ErrorAction SilentlyContinue
        }
        catch {
            Fail "Could not download/extract DynamoDB Local: $($_.Exception.Message)"
        }
        if (-not (Test-Path $DdbJar)) {
            Fail "DynamoDB Local jar is missing after extraction."
        }
    }

    Write-Info "Starting DynamoDB Local on port 4566..."
    $ddbOut = Join-Path $Root ".local\dynamodb-local.out.log"
    $ddbErr = Join-Path $Root ".local\dynamodb-local.err.log"
    $javaArgs = @(
        "-Djava.library.path=./DynamoDBLocal_lib",
        "-jar", "DynamoDBLocal.jar",
        "-sharedDb",
        "-port", "4566",
        "-dbPath", $DdbData
    )
    $ddbProc = Start-Process -FilePath $Java -ArgumentList $javaArgs -WorkingDirectory $DdbDir `
        -RedirectStandardOutput $ddbOut -RedirectStandardError $ddbErr -PassThru -WindowStyle Hidden
    Set-Content -Path (Join-Path $Root ".local\dynamodb-local.pid") -Value $ddbProc.Id -Encoding ASCII
    if (-not (Wait-ForPort 4566 30)) {
        Get-Content $ddbOut -ErrorAction SilentlyContinue | Select-Object -Last 20 | Write-Host
        Get-Content $ddbErr -ErrorAction SilentlyContinue | Select-Object -Last 20 | Write-Host
        Fail "DynamoDB Local did not start on port 4566."
    }
    Write-Info "DynamoDB Local started (PID $($ddbProc.Id))."
}

# ---------- Local-only dummy credentials (never real AWS credentials) ----------
$env:FG_DYNAMODB_ENDPOINT = $Endpoint
$env:AWS_ENDPOINT_URL_DYNAMODB = $Endpoint
$env:AWS_DEFAULT_REGION = $Region
$env:AWS_ACCESS_KEY_ID = "test"
$env:AWS_SECRET_ACCESS_KEY = "test"
$env:FG_USERS_TABLE = $UsersTable
$env:FG_FIELDS_TABLE = $FieldsTable
$env:FG_STATE_TABLE = $StateTable
$env:FG_NOTIFY_CHANNEL = "in_app"
$env:FG_LOCAL_DIR = (Join-Path $Root ".local\fg-aws")
$env:FG_MODE = "local"
$env:FG_LOCAL_API_PORT = "$Port"
$env:FG_ENABLE_DEV_ENDPOINTS = "true"
$env:SAM_CLI_TELEMETRY = "0"

# ---------- Tables ----------
Write-Info "Initializing DynamoDB tables..."
& $Python (Join-Path $Root "infra\localstack_init.py")
if ($LASTEXITCODE -ne 0) {
    Fail "infra/localstack_init.py failed with exit $LASTEXITCODE."
}
$tableNames = & $Aws dynamodb list-tables --endpoint-url $Endpoint --region $Region --output text
if ($LASTEXITCODE -ne 0) {
    Fail "Could not list DynamoDB tables at $Endpoint."
}
$tableText = ($tableNames | Out-String)
if (($tableText -notmatch [regex]::Escape($UsersTable)) -or ($tableText -notmatch [regex]::Escape($FieldsTable)) -or ($tableText -notmatch [regex]::Escape($StateTable))) {
    Fail "Expected tables were not found. Output: $tableText"
}
Write-Info "Tables verified: $UsersTable, $FieldsTable, $StateTable"

# ---------- SAM validate/build ----------
if (-not $SkipBuild) {
    Write-Info "Running sam validate and sam build (no deployment)..."
    & $Sam validate -t (Join-Path $Root "infra\template.yaml")
    if ($LASTEXITCODE -ne 0) {
        Fail "sam validate failed with exit $LASTEXITCODE."
    }
    & $Sam build -t (Join-Path $Root "infra\template.yaml")
    if ($LASTEXITCODE -ne 0) {
        Fail "sam build failed with exit $LASTEXITCODE."
    }
    Write-Info "SAM validation and build succeeded."
}

# ---------- Local API ----------
$apiUrl = "http://127.0.0.1:$Port"
if (Test-TcpPort $Port) {
    Write-Info "Port $Port is already listening; checking existing local API..."
}
else {
    Write-Info "Starting local API on $apiUrl with DynamoDB-backed handlers..."
    $apiOut = Join-Path $Root ".local\local_api_aws.out.log"
    $apiErr = Join-Path $Root ".local\local_api_aws.err.log"
    $apiProc = Start-Process -FilePath $Python -ArgumentList @("scripts\local_api.py") -WorkingDirectory $Root `
        -RedirectStandardOutput $apiOut -RedirectStandardError $apiErr -PassThru -WindowStyle Hidden
    Set-Content -Path (Join-Path $StateDir "local_api.pid") -Value $apiProc.Id -Encoding ASCII
    if (-not (Wait-ForPort $Port 20)) {
        Get-Content $apiOut -ErrorAction SilentlyContinue | Select-Object -Last 20 | Write-Host
        Get-Content $apiErr -ErrorAction SilentlyContinue | Select-Object -Last 20 | Write-Host
        Fail "Local API did not start on port $Port."
    }
    Write-Info "Local API started (PID $($apiProc.Id))."
}

try {
    $probe = Invoke-RestMethod -Method Get -Uri "$apiUrl/forecast?lat=26.2&lon=78.1&hours=1&scenario=frost" -TimeoutSec 10
    if (-not $probe.hours) {
        throw "forecast response had no hours"
    }
}
catch {
    Fail "Local API health check failed at $apiUrl. Check .local\local_api_aws.err.log. Error: $($_.Exception.Message)"
}
Write-Info "Local API health check passed: $apiUrl/forecast (demo:frost)."

Write-Host ""
Write-Info "Setup complete."
Write-Info "DynamoDB endpoint : $Endpoint (data: .local\dynamodb-data)"
Write-Info "Tables            : $UsersTable, $FieldsTable, $StateTable"
Write-Info "Local API         : $apiUrl (DynamoDB-backed handlers, dummy local credentials)"
Write-Info "SAM build         : .aws-sam\build (built; local invoke needs Docker/WSL2)"
Write-Info "Secrets           : untouched (no .env written; existing files preserved)"
Write-Info "Next              : powershell -NoProfile -ExecutionPolicy Bypass -File scripts\run_local_aws.ps1 -Port $Port"
exit 0
