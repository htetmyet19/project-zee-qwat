<#
  Local development PostgreSQL for ZeeQwat.

  Creates a private database cluster in %LOCALAPPDATA%\ZeeQwat\postgres on
  port 5433. It never touches a PostgreSQL service you already run on 5432.

    powershell -ExecutionPolicy Bypass -File backend\scripts\dev-db.ps1          # set up (first time) and start
    powershell -ExecutionPolicy Bypass -File backend\scripts\dev-db.ps1 stop     # stop
    powershell -ExecutionPolicy Bypass -File backend\scripts\dev-db.ps1 status

  On the first run it also writes a git-ignored .env with random local secrets.
#>
param([ValidateSet('start', 'stop', 'status')][string]$Action = 'start')
$ErrorActionPreference = 'Stop'

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$envFile = Join-Path $repo '.env'
$data = Join-Path $env:LOCALAPPDATA 'ZeeQwat\postgres'

function Find-PgBin {
    $cmd = Get-Command initdb -ErrorAction SilentlyContinue
    if ($cmd) { return Split-Path $cmd.Source }
    $dir = Get-ChildItem 'C:\Program Files\PostgreSQL' -Directory -ErrorAction SilentlyContinue |
        Sort-Object { [int]($_.Name -replace '\D', '') } -Descending | Select-Object -First 1
    if ($dir) { return Join-Path $dir.FullName 'bin' }
    throw 'PostgreSQL is not installed. Get version 15 or newer from https://www.postgresql.org/download/windows/'
}

function New-Secret([int]$bytes) {
    $buffer = New-Object byte[] $bytes
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($buffer)
    return ([BitConverter]::ToString($buffer) -replace '-', '').ToLower()
}

function Read-DotEnv([string]$key) {
    $line = Get-Content $envFile | Where-Object { $_ -match "^$key=" } | Select-Object -Last 1
    if (-not $line) { throw "$key is missing from .env" }
    return $line.Substring($key.Length + 1).Trim()
}

$bin = Find-PgBin

if ($Action -eq 'stop') { & "$bin\pg_ctl.exe" -D $data -m fast stop; exit $LASTEXITCODE }
if ($Action -eq 'status') { & "$bin\pg_ctl.exe" -D $data status; exit $LASTEXITCODE }

if (-not (Test-Path $envFile)) {
    $text = [IO.File]::ReadAllText((Join-Path $repo '.env.example'))
    $text = $text -replace 'DJANGO_SECRET_KEY=change-me', "DJANGO_SECRET_KEY=$(New-Secret 32)"
    $text = $text -replace 'POSTGRES_PASSWORD=change-me', "POSTGRES_PASSWORD=$(New-Secret 16)"
    $text = $text -replace 'POSTGRES_PORT=5432', 'POSTGRES_PORT=5433'
    [IO.File]::WriteAllText($envFile, $text)
    Write-Host 'Created .env with random local secrets.'
}

$port = Read-DotEnv 'POSTGRES_PORT'
$user = Read-DotEnv 'POSTGRES_USER'
$db = Read-DotEnv 'POSTGRES_DB'
$password = Read-DotEnv 'POSTGRES_PASSWORD'

if (-not (Test-Path (Join-Path $data 'PG_VERSION'))) {
    New-Item -ItemType Directory -Force (Split-Path $data) | Out-Null
    $pwFile = [IO.Path]::GetTempFileName()
    try {
        [IO.File]::WriteAllText($pwFile, $password)
        & "$bin\initdb.exe" -D $data -U $user --pwfile=$pwFile -A scram-sha-256 -E UTF8 --locale=C | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'initdb failed' }
    } finally { Remove-Item $pwFile -Force }
    Add-Content -Path (Join-Path $data 'postgresql.conf') -Encoding ascii -Value "port = $port`nlisten_addresses = 'localhost'"
    Write-Host "Created a database cluster in $data"
}

& "$bin\pg_ctl.exe" -D $data status | Out-Null
if ($LASTEXITCODE -ne 0) {
    # No -Wait: it would also wait for the database server itself, forever.
    Start-Process -FilePath "$bin\pg_ctl.exe" -WindowStyle Hidden `
        -ArgumentList @('-D', "`"$data`"", '-l', "`"$data\server.log`"", 'start')
    foreach ($attempt in 1..40) {
        & "$bin\pg_isready.exe" -h localhost -p $port -q
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Milliseconds 500
    }
}

$env:PGPASSWORD = $password
$exists = & "$bin\psql.exe" -h localhost -p $port -U $user -d postgres -tAc "select 1 from pg_database where datname = '$db'"
if ($LASTEXITCODE -ne 0) { throw "Cannot connect to PostgreSQL on port $port. See $data\server.log" }
if ($exists -ne '1') { & "$bin\createdb.exe" -h localhost -p $port -U $user $db }
Write-Host "PostgreSQL is ready on localhost:$port, database '$db'."
