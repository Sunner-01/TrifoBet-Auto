param(
  [Parameter(Mandatory=$true)][string]$PublicIp,
  [Parameter(Mandatory=$true)][string]$Device
)
$ErrorActionPreference = 'Stop'
$address = $null
if (-not [System.Net.IPAddress]::TryParse($PublicIp, [ref]$address)) { throw 'IP inválida' }
Push-Location (Join-Path $PSScriptRoot '../TrifoBetApp')
try {
  flutter pub get
  if ($LASTEXITCODE -ne 0) { throw 'No se instalaron las dependencias' }
  flutter run -d $Device "--dart-define=API_BASE_URL=http://$PublicIp/api"
  if ($LASTEXITCODE -ne 0) { throw 'Flutter no pudo iniciar la app' }
} finally { Pop-Location }
