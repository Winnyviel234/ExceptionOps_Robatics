param(
  [Parameter(Mandatory = $true)][string]$BackupFile
)
$ErrorActionPreference = 'Stop'
if (-not $env:RESTORE_DATABASE_URL) { throw 'Define RESTORE_DATABASE_URL para un entorno de restauración separado.' }
$target = [System.IO.Path]::GetFullPath($BackupFile)
if (-not (Test-Path -LiteralPath $target -PathType Leaf)) { throw 'No se encontró el archivo de backup indicado.' }
$psql = Get-Command psql -ErrorAction SilentlyContinue
if (-not $psql) { throw 'psql no está instalado o no está en PATH.' }
$uri = [System.Uri]$env:RESTORE_DATABASE_URL
if (-not $uri.IsAbsoluteUri -or -not $uri.UserInfo -or -not $uri.AbsolutePath.Trim('/')) {
  throw 'RESTORE_DATABASE_URL debe ser una URI PostgreSQL con usuario, contraseña y base de datos.'
}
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

  Write-Warning 'La restauración insertará estructura y/o datos en el destino seleccionado. Usa solo un entorno separado y vacío.'
  $confirmation = Read-Host "Escribe RESTORE para confirmar el destino $($uri.Host)/$($env:PGDATABASE)"
  if ($confirmation -cne 'RESTORE') { throw 'Restauración cancelada.' }
  & $psql.Source --set=ON_ERROR_STOP=on --single-transaction --dbname=$env:PGDATABASE --file=$target
  if ($LASTEXITCODE -ne 0) { throw 'psql informó un error; la transacción única se canceló.' }
  Write-Output 'Restauración ejecutada. Ejecuta validaciones funcionales en el entorno de destino.'
} finally {
  foreach ($name in $oldPgEnvironment.Keys) {
    [Environment]::SetEnvironmentVariable($name, $oldPgEnvironment[$name], 'Process')
  }
}
