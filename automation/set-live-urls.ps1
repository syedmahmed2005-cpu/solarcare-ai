# SolarCare production wiring (automation): points the LIVE site at the automation server (Azure VM).
# Sets the Railway api variables (N8N_WEBHOOK_BASE, CHATWOOT_URL and the CHATWOOT_* values from
# server/.env, INTERNAL_API_KEY) and the Vercel widget variables (VITE_CHATWOOT_*), then redeploys both.
# Replaces the old start-demo.ps1 (Cloudflare quick tunnels to the laptop); -StopTunnels stops any
# tunnel that script left running. No secrets in this file: tokens and ids come from automation/.env.
#
# Usage (from the project folder, Windows PowerShell):
#   powershell -ExecutionPolicy Bypass -File automation\set-live-urls.ps1
#   powershell -ExecutionPolicy Bypass -File automation\set-live-urls.ps1 -StopTunnels
#
# automation/.env needs: RAILWAY_PROJECT_TOKEN, RAILWAY_PROJECT_ID, RAILWAY_ENVIRONMENT_ID,
# RAILWAY_SERVICE_ID, VERCEL_TOKEN, VERCEL_PROJECT_ID, VERCEL_TEAM_ID (ids are not secret).
param(
  [switch]$StopTunnels
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$N8nUrl = 'https://n8n.solarcares.tech'
$ChatwootUrl = 'https://chat.solarcares.tech'
$DailyCap = '500'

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

# Calls the Railway public GraphQL API with a project token.
function Invoke-Railway([string]$Token, [string]$Query, [hashtable]$Variables) {
  $body = @{ query = $Query; variables = $Variables } | ConvertTo-Json -Depth 10 -Compress
  $result = Invoke-RestMethod -Uri 'https://backboard.railway.com/graphql/v2' -Method Post -ContentType 'application/json' `
    -Headers @{ 'Project-Access-Token' = $Token } -Body $body
  if ($result.errors) { throw "Railway API: $($result.errors[0].message)" }
  return $result.data
}

# Stops the Cloudflare quick tunnels started by the old start-demo.ps1 (pid files in %LOCALAPPDATA%).
if ($StopTunnels) {
  $stateDir = Join-Path $env:LOCALAPPDATA 'solarcare-demo'
  foreach ($name in 'n8n', 'chatwoot') {
    $pidFile = Join-Path $stateDir "$name-tunnel.pid"
    if (Test-Path $pidFile) {
      Stop-Process -Id (Get-Content $pidFile) -Force -ErrorAction SilentlyContinue
      Remove-Item $pidFile -Force
      Write-Host "Stopped the $name tunnel."
    }
  }
  Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force
}

$autoEnv = Read-EnvFile (Join-Path $Root 'automation\.env')
$serverEnv = Read-EnvFile (Join-Path $Root 'server\.env')
$clientEnv = Read-EnvFile (Join-Path $Root 'client\.env')
foreach ($key in 'RAILWAY_PROJECT_TOKEN', 'RAILWAY_PROJECT_ID', 'RAILWAY_ENVIRONMENT_ID', 'RAILWAY_SERVICE_ID', 'VERCEL_TOKEN', 'VERCEL_PROJECT_ID') {
  if (-not $autoEnv[$key]) { throw "$key is missing in automation/.env." }
}

# Railway api service: server URLs + the Chatwoot values written by chatwoot-setup.mjs --server.
$railwayVariables = @{ N8N_WEBHOOK_BASE = "$N8nUrl/webhook"; CHATWOOT_URL = $ChatwootUrl; WHATSAPP_DAILY_CAP = $DailyCap }
foreach ($key in 'INTERNAL_API_KEY', 'CHATWOOT_BOT_TOKEN', 'CHATWOOT_IDENTITY_SECRET', 'CHATWOOT_WEBHOOK_SECRET',
  'CHATWOOT_WEBHOOK_TOLERANCE_SECONDS', 'CHATWOOT_ACCOUNT_ID', 'CHATWOOT_WHATSAPP_INBOX_ID',
  'CHATWOOT_WHATSAPP_INBOX_IDENTIFIER', 'CHATWOOT_WHATSAPP_ACCESS_TOKEN') {
  if (-not $serverEnv[$key]) { throw "$key is missing in server/.env (run node automation/chatwoot-setup.mjs --server first)." }
  $railwayVariables[$key] = $serverEnv[$key]
}
if ($autoEnv['INTERNAL_API_KEY'] -ne $serverEnv['INTERNAL_API_KEY']) { throw 'INTERNAL_API_KEY differs between automation/.env and server/.env.' }
$token = $autoEnv['RAILWAY_PROJECT_TOKEN']
$ids = @{ projectId = $autoEnv['RAILWAY_PROJECT_ID']; environmentId = $autoEnv['RAILWAY_ENVIRONMENT_ID']; serviceId = $autoEnv['RAILWAY_SERVICE_ID'] }
$upsert = 'mutation($input: VariableCollectionUpsertInput!) { variableCollectionUpsert(input: $input) }'
Invoke-Railway $token $upsert @{ input = ($ids + @{ variables = $railwayVariables; skipDeploys = $true }) } | Out-Null
$redeploy = 'mutation($environmentId: String!, $serviceId: String!) { serviceInstanceRedeploy(environmentId: $environmentId, serviceId: $serviceId) }'
Invoke-Railway $token $redeploy @{ environmentId = $ids.environmentId; serviceId = $ids.serviceId } | Out-Null
Write-Host "Railway: $($railwayVariables.Count) variables set on the api service, redeploy started."

# Vercel: Chatwoot widget variables, then redeploy the latest production deployment.
$vercelVariables = @{ VITE_CHATWOOT_BASE_URL = $ChatwootUrl; VITE_CHATWOOT_WEBSITE_TOKEN = $clientEnv['VITE_CHATWOOT_WEBSITE_TOKEN'] }
if (-not $vercelVariables.VITE_CHATWOOT_WEBSITE_TOKEN) { throw 'VITE_CHATWOOT_WEBSITE_TOKEN is missing in client/.env.' }
$headers = @{ Authorization = "Bearer $($autoEnv['VERCEL_TOKEN'])" }
$project = $autoEnv['VERCEL_PROJECT_ID']
$teamQuery = ''
if ($autoEnv['VERCEL_TEAM_ID']) { $teamQuery = "teamId=$($autoEnv['VERCEL_TEAM_ID'])&" }
foreach ($key in $vercelVariables.Keys) {
  $body = @{ key = $key; value = $vercelVariables[$key]; type = 'plain'; target = @('production', 'preview') } | ConvertTo-Json -Compress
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
Write-Host "Live site now uses $N8nUrl and $ChatwootUrl (allow about 2 minutes for both redeploys)."
