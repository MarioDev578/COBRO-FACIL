# Conecta el teléfono por USB al servidor de Expo y abre la app de desarrollo.
# Uso:  npm run usb      (con `npx expo start` corriendo en otra terminal)

$ErrorActionPreference = 'Stop'

$sdk = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Android\Sdk'
$adb = Join-Path $sdk 'platform-tools\adb.exe'
if (-not (Test-Path $adb)) {
  Write-Host "No se encontró adb en $adb" -ForegroundColor Red
  exit 1
}

# Solo para esta ejecución: Expo y adb encuentran el SDK sin tocar la configuración de Windows.
$env:ANDROID_HOME = $sdk
$env:Path = "$sdk\platform-tools;$env:Path"

& $adb start-server | Out-Null
$estado = (& $adb get-state 2>$null)
if ($estado -ne 'device') {
  Write-Host 'No hay teléfono autorizado. Conecta el cable y toca "Permitir depuración USB".' -ForegroundColor Yellow
  & $adb devices
  exit 1
}

& $adb reverse tcp:8081 tcp:8081 | Out-Null
Write-Host 'Puerto 8081 redirigido por USB.' -ForegroundColor Green

& $adb shell am start -a android.intent.action.VIEW -d 'exp+cobrofacil://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081' | Out-Null
Write-Host 'App abierta en el teléfono.' -ForegroundColor Green
