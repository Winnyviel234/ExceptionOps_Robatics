param(
  [string]$OutputRoot = (Join-Path $PSScriptRoot '..\..\database\backups')
)
$ErrorActionPreference = 'Stop'

if (-not $env:DATABASE_URL) { throw 'Define DATABASE_URL en el entorno desde un gestor de secretos.' }
$pgDump = Get-Command pg_dump -ErrorAction SilentlyContinue
if (-not $pgDump) { throw 'pg_dump no está instalado o no está en PATH.' }
$uri = [System.Uri]$env:DATABASE_URL
if (-not $uri.IsAbsoluteUri -or -not $uri.UserInfo -or -not $uri.AbsolutePath.Trim('/')) {
  throw 'DATABASE_URL debe ser una URI PostgreSQL con usuario, contraseña y base de datos.'
}

$resolvedRoot = [System.IO.Path]::GetFullPath($OutputRoot)
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$destination = Join-Path $resolvedRoot $stamp
New-Item -ItemType Directory -Force -Path $destination | Out-Null
$credentials = $uri.UserInfo.Split(':', 2)
$oldPgEnvironment = @{}
foreach ($name in @('PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD', 'PGSSLMODE')) {
  $oldPgEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}

try {
  $env:PGHOST = $uri.Host
  $env:PGPORT = if ($uri.Port -gt 0) { [string]$uri.Port } else { '5432' }
  $env:PGDATABASE = [Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart('/'))
  $env:PGUSER = [Uri]::UnescapeDataString($credentials[0])
  $env:PGPASSWORD = if ($credentials.Count -gt 1) { [Uri]::UnescapeDataString($credentials[1]) } else { '' }
  $sslModeMatch = [regex]::Match($uri.Query, '(?:\?|&)sslmode=([^&]+)')
  $env:PGSSLMODE = if ($sslModeMatch.Success) { [Uri]::UnescapeDataString($sslModeMatch.Groups[1].Value) } else { 'require' }

  & $pgDump.Source --no-owner --no-privileges --schema-only --file (Join-Path $destination 'database_schema.sql') --dbname=$env:PGDATABASE
  if ($LASTEXITCODE -ne 0) { throw 'pg_dump schema-only falló.' }
  & $pgDump.Source --no-owner --no-privileges --data-only --file (Join-Path $destination 'database_data.sql') --dbname=$env:PGDATABASE
  if ($LASTEXITCODE -ne 0) { throw 'pg_dump data-only falló.' }
  & $pgDump.Source --no-owner --no-privileges --file (Join-Path $destination 'full_backup.sql') --dbname=$env:PGDATABASE
  if ($LASTEXITCODE -ne 0) { throw 'pg_dump full falló.' }

  Get-ChildItem -LiteralPath $destination -File | Get-FileHash -Algorithm SHA256 |
    ForEach-Object { "{0}  {1}" -f $_.Hash, (Split-Path $_.Path -Leaf) } |
    Set-Content -LiteralPath (Join-Path $destination 'SHA256SUMS.txt') -Encoding ascii
  Write-Output "Backup creado: $destination"
} catch {
  Write-Error $_
  throw 'Backup incompleto; no lo uses para restaurar. Conserva el directorio para inspección y corrige la causa.'
} finally {
  foreach ($name in $oldPgEnvironment.Keys) {
    [Environment]::SetEnvironmentVariable($name, $oldPgEnvironment[$name], 'Process')
  }
}
