# SolarCare live demo (automation): connects the LIVE site (solarcares.tech + api.solarcares.tech)
# to the local Docker stack (n8n + WAHA + Chatwoot) through two free Cloudflare quick tunnels.
# Starts Docker, starts or reuses both tunnels, switches the stack to live mode and, when a tunnel URL
# changed, updates the Railway api service variables + redeploys it and updates Vercel + redeploys it.
# No secrets in this file: tokens and ids are read from automation/.env and server/.env.
#
# Usage (from the project folder, Windows PowerShell):
#   powershell -ExecutionPolicy Bypass -File automation\start-demo.ps1          start / refresh the live demo
#   powershell -ExecutionPolicy Bypass -File automation\start-demo.ps1 -Force   push Railway + Vercel again
#   powershell -ExecutionPolicy Bypass -File automation\start-demo.ps1 -Stop    stop the tunnels and Docker
#
# automation/.env needs: RAILWAY_PROJECT_TOKEN (Railway project token for the api environment),
# RAILWAY_PROJECT_ID, RAILWAY_ENVIRONMENT_ID, RAILWAY_SERVICE_ID, VERCEL_TOKEN, VERCEL_PROJECT_ID,
# VERCEL_TEAM_ID (ids are not secret). Without a token that step is skipped with a message.
param(
  [switch]$Force,
  [switch]$Stop
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$AutomationEnv = Join-Path $Root 'automation\.env'
$ServerEnv = Join-Path $Root 'server\.env'
$Compose = Join-Path $Root 'automation\docker-compose.yml'
$StateDir = Join-Path $env:LOCALAPPDATA 'solarcare-demo'
$StateFile = Join-Path $StateDir 'state.json'
$LiveApi = 'https://api.solarcares.tech'
$LiveSite = 'https://solarcares.tech'
$DailyCap = '500'
New-Item -ItemType Directory -Force $StateDir | Out-Null

# Prints one step heading.
function Write-Step([string]$Text) { Write-Host ""; Write-Host "== $Text" -ForegroundColor Cyan }

# Reads KEY=value lines of a .env file into a hashtable (values are never printed).
function Read-EnvFile([string]$Path) {
  $values = @{}
  if (Test-Path $Path) {
    foreach ($line in Get-Content $Path) {
      if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)$') { $values[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'") }
    }
  }
  return $values
}

# Replaces or appends KEY=value lines in a .env file and keeps every other line.
function Set-EnvValues([string]$Path, [hashtable]$Updates) {
  $lines = @()
  if (Test-Path $Path) { $lines = @(Get-Content $Path) }
  $pending = @{} + $Updates
  $result = @(foreach ($line in $lines) {
    if ($line -match '^\s*([A-Z0-9_]+)\s*=' -and $pending.ContainsKey($Matches[1])) {
      $key = $Matches[1]; "$key=$($pending[$key])"; $pending.Remove($key)
    } else { $line }
  })
  foreach ($key in @($pending.Keys)) { $result += "$key=$($pending[$key])" }
  Set-Content -Path $Path -Value $result -Encoding ASCII
}

# Reads the saved demo state (tunnel URLs and what was last pushed to Railway / Vercel).
function Get-State {
  if (Test-Path $StateFile) { return Get-Content $StateFile -Raw | ConvertFrom-Json }
  return [pscustomobject]@{}
}

# Saves one value in the demo state file.
function Set-StateValue([string]$Name, $Value) {
  $state = Get-State
  $state | Add-Member -NotePropertyName $Name -NotePropertyValue $Value -Force
  $state | ConvertTo-Json | Set-Content -Path $StateFile -Encoding ASCII
}

# Finds cloudflared.exe (installed with: winget install --id Cloudflare.cloudflared).
function Get-Cloudflared {
  $command = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  foreach ($path in @("${env:ProgramFiles(x86)}\cloudflared\cloudflared.exe", "$env:ProgramFiles\cloudflared\cloudflared.exe")) {
    if (Test-Path $path) { return $path }
  }
  throw 'cloudflared is not installed. Run: winget install --id Cloudflare.cloudflared'
}

# True when a quick tunnel URL answers through Cloudflare (530 / 1033 means the tunnel is gone).
function Test-TunnelUrl([string]$Url) {
  if (-not $Url) { return $false }
  try {
    $response = Invoke-WebRequest -Uri $Url -Method Head -UseBasicParsing -TimeoutSec 15 -MaximumRedirection 0
    return $true
  } catch {
    $status = 0
    if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
    return ($status -gt 0 -and $status -ne 530 -and $status -ne 502)
  }
}

# Stops a tunnel started earlier by this script.
function Stop-Tunnel([string]$Name) {
  $pidFile = Join-Path $StateDir "$Name-tunnel.pid"
  if (Test-Path $pidFile) {
    $tunnelPid = Get-Content $pidFile
    Stop-Process -Id $tunnelPid -Force -ErrorAction SilentlyContinue
    Remove-Item $pidFile -Force
  }
}

# Reuses a running tunnel or starts a new quick tunnel (the trycloudflare API is sometimes slow, so retry).
function Start-Tunnel([string]$Name, [int]$Port) {
  $state = Get-State
  $savedUrl = $state."$($Name)Url"
  $pidFile = Join-Path $StateDir "$Name-tunnel.pid"
  if ((Test-Path $pidFile) -and (Get-Process -Id (Get-Content $pidFile) -ErrorAction SilentlyContinue) -and (Test-TunnelUrl $savedUrl)) {
    Write-Host "$Name tunnel still running: $savedUrl"
    return $savedUrl
  }
  Stop-Tunnel $Name
  $exe = Get-Cloudflared
  # Go's own DNS resolver: with the default Windows resolver the quick-tunnel request often times out here.
  $env:GODEBUG = 'netdns=go'
  for ($attempt = 1; $attempt -le 6; $attempt++) {
    $log = Join-Path $StateDir "$Name-tunnel.log"
    if (Test-Path $log) { Remove-Item $log -Force }
    $process = Start-Process -FilePath $exe -WindowStyle Hidden -PassThru `
      -ArgumentList "tunnel --no-autoupdate --url http://localhost:$Port --logfile `"$log`""
    Set-Content -Path $pidFile -Value $process.Id
    $deadline = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $deadline -and -not $process.HasExited) {
      Start-Sleep -Seconds 2
      if (Test-Path $log) {
        # The tunnel URL, not api.trycloudflare.com (which also appears in a failed-request message).
        $match = Select-String -Path $log -Pattern 'https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com' | Select-Object -First 1
        if ($match) {
          $url = $match.Matches[0].Value
          Set-StateValue "$($Name)Url" $url
          Write-Host "$Name tunnel: $url (attempt $attempt)"
          return $url
        }
      }
    }
    Write-Host "$Name tunnel attempt $attempt failed, retrying..." -ForegroundColor Yellow
    Stop-Tunnel $Name
  }
  throw "Could not start the $Name quick tunnel. Check your internet connection and run the script again."
}

# Waits until a local URL answers (any HTTP status).
function Wait-Http([string]$Url, [string]$Name, [int]$Seconds = 180) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    try { Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5 | Out-Null; return } catch {
      if ($_.Exception.Response) { return }
    }
    Start-Sleep -Seconds 3
  }
  throw "$Name did not start within $Seconds seconds ($Url)."
}

# Calls the Railway public GraphQL API with a project token.
function Invoke-Railway([string]$Token, [string]$Query, [hashtable]$Variables) {
  $body = @{ query = $Query; variables = $Variables } | ConvertTo-Json -Depth 10 -Compress
  $result = Invoke-RestMethod -Uri 'https://backboard.railway.com/graphql/v2' -Method Post -ContentType 'application/json' `
    -Headers @{ 'Project-Access-Token' = $Token } -Body $body
  if ($result.errors) { throw "Railway API: $($result.errors[0].message)" }
  return $result.data
}

# Sets the live API variables on the Railway api service and redeploys it.
function Update-Railway([hashtable]$AutoEnv, [hashtable]$Variables) {
  $token = $AutoEnv['RAILWAY_PROJECT_TOKEN']
  foreach ($key in 'RAILWAY_PROJECT_ID','RAILWAY_ENVIRONMENT_ID','RAILWAY_SERVICE_ID') {
    if (-not $AutoEnv[$key]) { $token = $null; Write-Host "$key is missing in automation/.env." -ForegroundColor Yellow }
  }
  if (-not $token) { Write-Host 'Railway step skipped: set RAILWAY_PROJECT_TOKEN and the Railway ids in automation/.env.' -ForegroundColor Yellow; return $false }
  $ids = @{ projectId = $AutoEnv['RAILWAY_PROJECT_ID']; environmentId = $AutoEnv['RAILWAY_ENVIRONMENT_ID']; serviceId = $AutoEnv['RAILWAY_SERVICE_ID'] }
  $upsert = 'mutation($input: VariableCollectionUpsertInput!) { variableCollectionUpsert(input: $input) }'
  Invoke-Railway $token $upsert @{ input = ($ids + @{ variables = $Variables; skipDeploys = $true }) } | Out-Null
  $redeploy = 'mutation($environmentId: String!, $serviceId: String!) { serviceInstanceRedeploy(environmentId: $environmentId, serviceId: $serviceId) }'
  Invoke-Railway $token $redeploy @{ environmentId = $ids.environmentId; serviceId = $ids.serviceId } | Out-Null
  Write-Host "Railway: $($Variables.Count) variables set on the api service, redeploy started."
  return $true
}

# Sets the Chatwoot widget variables on Vercel and redeploys the latest production deployment.
function Update-Vercel([hashtable]$AutoEnv, [hashtable]$Variables) {
  $token = $AutoEnv['VERCEL_TOKEN']; $project = $AutoEnv['VERCEL_PROJECT_ID']; $team = $AutoEnv['VERCEL_TEAM_ID']
  if (-not $token -or -not $project) { Write-Host 'Vercel step skipped: set VERCEL_TOKEN and VERCEL_PROJECT_ID (and VERCEL_TEAM_ID) in automation/.env.' -ForegroundColor Yellow; return $false }
  $headers = @{ Authorization = "Bearer $token" }
  $teamQuery = ''
  if ($team) { $teamQuery = "teamId=$team&" }
  foreach ($key in $Variables.Keys) {
    $body = @{ key = $key; value = $Variables[$key]; type = 'plain'; target = @('production', 'preview') } | ConvertTo-Json -Compress
    Invoke-RestMethod -Uri "https://api.vercel.com/v10/projects/$project/env?$($teamQuery)upsert=true" -Method Post `
      -Headers $headers -ContentType 'application/json' -Body $body | Out-Null
  }
  $latest = Invoke-RestMethod -Uri "https://api.vercel.com/v6/deployments?$($teamQuery)projectId=$project&target=production&state=READY&limit=1" -Headers $headers
  if (-not $latest.deployments) { throw 'Vercel: no ready production deployment to redeploy.' }
  $source = $latest.deployments[0]
  $body = @{ name = $source.name; deploymentId = $source.uid; target = 'production' } | ConvertTo-Json -Compress
  $deployment = Invoke-RestMethod -Uri "https://api.vercel.com/v13/deployments?$($teamQuery)forceNew=1" -Method Post `
    -Headers $headers -ContentType 'application/json' -Body $body
  Write-Host "Vercel: widget variables set, production redeploy started ($($deployment.url))."
  return $true
}

if ($Stop) {
  Write-Step 'Stopping the demo'
  Stop-Tunnel 'n8n'; Stop-Tunnel 'chatwoot'
  docker compose -f $Compose down
  Write-Host 'Tunnels and Docker services stopped (data stays in the Docker volumes).'
  Write-Host 'The live site still points at the old tunnel URLs until the next start-demo run.'
  return
}

Write-Step 'Docker'
docker info *> $null
if ($LASTEXITCODE -ne 0) {
  $desktop = "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe"
  if (-not (Test-Path $desktop)) { throw 'Docker is not running and Docker Desktop was not found.' }
  Write-Host 'Starting Docker Desktop...'
  Start-Process $desktop
  $deadline = (Get-Date).AddMinutes(3)
  do { Start-Sleep -Seconds 5; docker info *> $null } while ($LASTEXITCODE -ne 0 -and (Get-Date) -lt $deadline)
  if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop did not start within 3 minutes.' }
}
docker compose -f $Compose up -d
if ($LASTEXITCODE -ne 0) { throw 'docker compose up failed.' }

Write-Step 'Cloudflare quick tunnels'
$n8nUrl = Start-Tunnel 'n8n' 5678
$chatwootUrl = Start-Tunnel 'chatwoot' 3001

Write-Step 'Live mode for n8n and Chatwoot'
Set-EnvValues $AutomationEnv @{
  CHATWOOT_FRONTEND_URL = $chatwootUrl
  CHATWOOT_ALLOW_PRIVATE_NETWORK = 'false'
  N8N_BACKEND_URL = $LiveApi
}
docker compose -f $Compose up -d
if ($LASTEXITCODE -ne 0) { throw 'docker compose up failed.' }
Wait-Http 'http://localhost:3001/api' 'Chatwoot'
Wait-Http 'http://localhost:5678/healthz' 'n8n'
node (Join-Path $Root 'automation\chatwoot-setup.mjs') --live
if ($LASTEXITCODE -ne 0) { throw 'Chatwoot setup failed.' }

$autoEnv = Read-EnvFile $AutomationEnv
$serverEnv = Read-EnvFile $ServerEnv
$railwayVariables = @{
  N8N_WEBHOOK_BASE = "$n8nUrl/webhook"
  CHATWOOT_URL = $chatwootUrl
  WHATSAPP_DAILY_CAP = $DailyCap
}
foreach ($key in 'INTERNAL_API_KEY','CHATWOOT_BOT_TOKEN','CHATWOOT_IDENTITY_SECRET','CHATWOOT_WEBHOOK_SECRET',
  'CHATWOOT_WEBHOOK_TOLERANCE_SECONDS','CHATWOOT_ACCOUNT_ID','CHATWOOT_WHATSAPP_INBOX_ID',
  'CHATWOOT_WHATSAPP_INBOX_IDENTIFIER','CHATWOOT_WHATSAPP_ACCESS_TOKEN') {
  if (-not $serverEnv[$key]) { throw "$key is missing in server/.env (run node automation/chatwoot-setup.mjs first)." }
  $railwayVariables[$key] = $serverEnv[$key]
}
# INTERNAL_API_KEY on Railway must equal the key local n8n and WAHA use (automation/.env).
if ($autoEnv['INTERNAL_API_KEY'] -and $autoEnv['INTERNAL_API_KEY'] -ne $serverEnv['INTERNAL_API_KEY']) {
  throw 'INTERNAL_API_KEY differs between automation/.env and server/.env; make them equal first.'
}

$state = Get-State
$fingerprint = "$n8nUrl|$chatwootUrl|$DailyCap"
Write-Step 'Railway api service'
if ($Force -or $state.railwayApplied -ne $fingerprint) {
  if (Update-Railway $autoEnv $railwayVariables) { Set-StateValue 'railwayApplied' $fingerprint }
} else { Write-Host 'Railway already uses these tunnel URLs.' }

Write-Step 'Vercel frontend'
$vercelVariables = @{ VITE_CHATWOOT_BASE_URL = $chatwootUrl; VITE_CHATWOOT_WEBSITE_TOKEN = (Read-EnvFile (Join-Path $Root 'client\.env'))['VITE_CHATWOOT_WEBSITE_TOKEN'] }
if (-not $vercelVariables.VITE_CHATWOOT_WEBSITE_TOKEN) { throw 'VITE_CHATWOOT_WEBSITE_TOKEN is missing in client/.env.' }
if ($Force -or $state.vercelApplied -ne $chatwootUrl) {
  if (Update-Vercel $autoEnv $vercelVariables) { Set-StateValue 'vercelApplied' $chatwootUrl }
} else { Write-Host 'Vercel already uses this Chatwoot tunnel.' }

Write-Step 'Ready'
Write-Host "Live site:        $LiveSite (Railway and Vercel need about 2 minutes after a redeploy)"
Write-Host "Chatwoot:         $chatwootUrl  (also http://localhost:3001)"
Write-Host "n8n:              $n8nUrl  (also http://localhost:5678)"
Write-Host 'WhatsApp stays in dry-run (WHATSAPP_DRY_RUN=true on n8n).'
