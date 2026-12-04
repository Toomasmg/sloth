# Compila el APK, lo firma con tu clave y lo publica en una release «celu-vX.Y.Z».
# Correlo en tu propia ventana de PowerShell: apksigner pide la contraseña, salvo que la hayas guardado
# con -GuardarClave (queda cifrada para tu usuario de Windows en ~/.sloth-keys/celu.pass).
param([switch]$SinSubir, [switch]$GuardarClave)
$ErrorActionPreference = 'Stop'

$clave = "$env:USERPROFILE\.sloth-keys\celu.jks"
$guardada = "$env:USERPROFILE\.sloth-keys\celu.pass"
if (-not (Test-Path $clave)) { throw "Falta la clave de firma: $clave" }
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = 'C:\Program Files\Microsoft\jdk-17.0.21.102-hotspot' }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = 'D:\Android\Sdk' }
if (-not $env:NDK_HOME) { $env:NDK_HOME = "$env:ANDROID_HOME\ndk\28.2.13676358" }

# La contraseña viaja a keytool y apksigner por una variable de entorno que vive solo mientras corren.
function Invoke-ConClave([securestring]$secreta, [scriptblock]$accion) {
  $env:SLOTH_CELU_PASS = [System.Net.NetworkCredential]::new('', $secreta).Password
  try { & $accion } finally { Remove-Item Env:SLOTH_CELU_PASS }
}

if ($GuardarClave) {
  $secreta = Read-Host 'Contraseña de celu.jks' -AsSecureString
  Invoke-ConClave $secreta { & "$env:JAVA_HOME\bin\keytool.exe" -list -keystore $clave -alias sloth -storepass:env SLOTH_CELU_PASS | Out-Null }
  if ($LASTEXITCODE) { throw 'Esa contraseña no abre la clave. No se guardó nada.' }
  ConvertFrom-SecureString $secreta | Set-Content $guardada -Encoding ascii
  Write-Host "Contraseña guardada en $guardada. Para olvidarla, borrá ese archivo." -ForegroundColor Green
  return
}

$version = (Get-Content "$PSScriptRoot\src-tauri\tauri.conf.json" -Raw | ConvertFrom-Json).version
Push-Location $PSScriptRoot
try { npm run tauri -- android build --apk --target aarch64; if ($LASTEXITCODE) { throw 'Falló la compilación.' } }
finally { Pop-Location }

$sin = "$PSScriptRoot\src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release-unsigned.apk"
$salida = "$PSScriptRoot\dist"
New-Item -ItemType Directory -Force $salida | Out-Null
$apk = "$salida\Sloth-celu-$version.apk"
$firmador = "$env:ANDROID_HOME\build-tools\36.0.0\apksigner.bat"
if (Test-Path $guardada) {
  $secreta = Get-Content $guardada | ConvertTo-SecureString
  Invoke-ConClave $secreta { & $firmador sign --ks $clave --ks-key-alias sloth --ks-pass env:SLOTH_CELU_PASS --out $apk $sin }
} else {
  & $firmador sign --ks $clave --ks-key-alias sloth --out $apk $sin
}
if ($LASTEXITCODE) { throw 'No se pudo firmar.' }
& $firmador verify $apk
if ($LASTEXITCODE) { throw 'La firma no verifica.' }
Write-Host "APK firmado: $apk" -ForegroundColor Green
if ($SinSubir) { return }

# --latest=false: la «última» release es la que miran las apps de PC para actualizarse.
gh release create "celu-v$version" $apk -R Toomasmg/sloth --latest=false --title "Sloth para el celu $version" --notes "APK de Sloth para Android $version. Descargalo en el teléfono y aceptá instalar."
if ($LASTEXITCODE) { throw 'No se pudo publicar.' }
Write-Host "Publicado celu-v$version" -ForegroundColor Green
