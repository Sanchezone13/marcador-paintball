# Publica Marcador Paintball en GitHub Pages.
# Primera vez: crea el repositorio público y activa Pages. Después: sube los cambios.
# Uso: powershell -ExecutionPolicy Bypass -File .\deploy.ps1 "mensaje del cambio"
param([string]$Message = "Actualizar Marcador Paintball")
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

gh auth status | Out-Null
if (-not $?) { Write-Error "Primero ejecuta: gh auth login"; exit 1 }

$login = gh api user --jq .login
$id = gh api user --jq .id

# Identidad de git solo para este repositorio, con el correo privado "noreply" de GitHub
if (-not (git config user.name)) { git config user.name $login }
if (-not (git config user.email)) { git config user.email "$id+$login@users.noreply.github.com" }

# Fuerza la actualización del modo sin conexión en los teléfonos: sube la versión de la caché
$sw = [System.IO.File]::ReadAllText("$PSScriptRoot\sw.js")
if ($sw -match "paintball-v(\d+)") {
  $next = [int]$Matches[1] + 1
  $sw = $sw -replace "paintball-v\d+", "paintball-v$next"
  [System.IO.File]::WriteAllText("$PSScriptRoot\sw.js", $sw)
  # Compilación y fecha que se ven en Más (la versión, p. ej. 1.0.0-beta.1, se cambia a mano en app.js)
  $app = [System.IO.File]::ReadAllText("$PSScriptRoot\app.js")
  $app = $app -replace "const APP_BUILD = \d+;", "const APP_BUILD = $next;"
  $app = $app -replace "const APP_DATE = '[0-9-]+';", "const APP_DATE = '$(Get-Date -Format yyyy-MM-dd)';"
  [System.IO.File]::WriteAllText("$PSScriptRoot\app.js", $app, (New-Object System.Text.UTF8Encoding $false))
}

git add -A
git diff --cached --quiet
if (-not $?) { git commit -m $Message }

# Rama principal "main"
if ((git symbolic-ref --short HEAD) -ne "main") { git branch -M main }

$hasRemote = git remote | Select-String -Quiet "origin"
if (-not $hasRemote) {
  gh repo create marcador-paintball --public --source . --push --description "Marcador y ranking para partidas de paintball (PWA)"
  gh api -X POST "repos/$login/marcador-paintball/pages" -f "source[branch]=main" -f "source[path]=/" | Out-Null
} else {
  git push origin main
}

Write-Host ""
Write-Host "Listo. URL (puede tardar 1-2 min en estar activa): https://$login.github.io/marcador-paintball/" -ForegroundColor Green
