# Builds the signed YAWA ZONE release APK for the Solana dApp Store on Windows.
# Usage, from the repository folder in PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\build-release.ps1 -Keystore C:\keys\yawa-zone-dappstore.keystore
# Asks for the passwords (hidden), builds, checks the signature and writes
# out\YAWA-ZONE-<version>-<code>.apk with its SHA-256. Nothing is saved to disk except the APK.
# Guide: docs/BUILD_WINDOWS.md
param(
  [Parameter(Mandatory = $true)][string]$Keystore,
  [string]$Alias = 'chronicle-of-chagy',
  [string]$Sdk = "$env:LOCALAPPDATA\Android\Sdk",
  [string]$Jdk = "$env:ProgramFiles\Android\Android Studio\jbr"
)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)

function Fail($msg) { Write-Host "`nERROR: $msg" -ForegroundColor Red; exit 1 }
function Plain($s) { [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)) }

# ---- tools ----
if (-not (Test-Path $Keystore)) { Fail "Keystore not found: $Keystore" }
if (-not (Test-Path "$Jdk\bin\java.exe")) { Fail "Java not found in $Jdk. Install Android Studio, or pass -Jdk <folder with bin\java.exe>." }
if (-not (Test-Path "$Sdk\platforms")) { Fail "Android SDK not found in $Sdk. Open Android Studio once (it installs the SDK), or pass -Sdk <folder>." }
$node = (& node -v) 2>$null
if (-not $node) { Fail 'Node.js is not installed (nodejs.org, version 24).' }
if ([int]($node.TrimStart('v').Split('.')[0]) -lt 24) { Fail "Node.js $node is too old: install version 24 from nodejs.org." }
$bt = Get-ChildItem "$Sdk\build-tools" -Directory | Sort-Object { [version]($_.Name -replace '[^0-9.]', '') } | Select-Object -Last 1
if (-not $bt) { Fail 'No Android build-tools installed: Android Studio > SDK Manager > SDK Tools > Android SDK Build-Tools.' }

$env:JAVA_HOME = $Jdk
$env:ANDROID_HOME = $Sdk
$env:ANDROID_SDK_ROOT = $Sdk
$env:Path = "$Jdk\bin;$($bt.FullName);$env:Path"

# ---- signing (environment only, for this window) ----
$ksPass = Plain (Read-Host 'Keystore password (hidden)' -AsSecureString)
$keyPass = Plain (Read-Host 'Key password (hidden; press Enter if it is the same)' -AsSecureString)
if (-not $keyPass) { $keyPass = $ksPass }
& keytool -list -keystore $Keystore -alias $Alias -storepass $ksPass *> $null
if ($LASTEXITCODE -ne 0) { Fail "keytool could not open alias '$Alias' with that password. Check the password, or list the aliases: keytool -list -keystore `"$Keystore`"" }
$env:CHAGY_KEYSTORE = (Resolve-Path $Keystore).Path
$env:CHAGY_KEY_ALIAS = $Alias
$env:CHAGY_KEYSTORE_PASSWORD = $ksPass
$env:CHAGY_KEY_PASSWORD = $keyPass

try {
  Write-Host "`n== 1/4 installing packages" -ForegroundColor Cyan
  & npm ci; if ($LASTEXITCODE -ne 0) { Fail 'npm ci failed' }
  Write-Host "`n== 2/4 building the game (store mode)" -ForegroundColor Cyan
  & npm run build:android; if ($LASTEXITCODE -ne 0) { Fail 'web build failed' }
  & npx cap sync android; if ($LASTEXITCODE -ne 0) { Fail 'cap sync failed' }
  Write-Host "`n== 3/4 building and signing the APK (first time: 10+ minutes)" -ForegroundColor Cyan
  New-Item -ItemType Directory -Force out | Out-Null
  $log = (Join-Path (Get-Location) 'out\gradle-release.log')
  Push-Location android
  # every line is shown and also saved to out\gradle-release.log; Gradle writes some lines to
  # stderr, which must not stop the script, so errors are judged by the exit code only
  $ErrorActionPreference = 'Continue'
  & .\gradlew.bat assembleRelease --console=plain 2>&1 | ForEach-Object { "$_" } | Tee-Object -FilePath $log
  $code = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'
  Pop-Location
  if ($code -ne 0) {
    $lines = Get-Content $log
    $start = ($lines | Select-String -SimpleMatch '* What went wrong:' | Select-Object -First 1).LineNumber
    if ($start) {
      $end = ($lines | Select-String -SimpleMatch '* Try:' | Where-Object { $_.LineNumber -gt $start } | Select-Object -First 1).LineNumber
      if (-not $end) { $end = [Math]::Min($lines.Count, $start + 40) }
      $why = $lines[($start - 1)..($end - 2)]
      $why | Set-Content out\gradle-error.txt
      Write-Host "`n---- the reason Gradle gave (also in out\gradle-error.txt) ----" -ForegroundColor Yellow
      $why | ForEach-Object { Write-Host $_ }
    }
    Fail "Gradle build failed. Full log: $log"
  }

  Write-Host "`n== 4/4 checking the APK" -ForegroundColor Cyan
  $apk = 'android\app\build\outputs\apk\release\app-release.apk'
  $badging = & "$($bt.FullName)\aapt2.exe" dump badging $apk
  $pkg = ($badging | Select-String "^package:").Line
  Write-Host $pkg
  if ($pkg -notmatch "name='app.chronicleofchagy'") { Fail 'wrong package name' }
  $certs = & "$($bt.FullName)\apksigner.bat" verify --verbose --print-certs $apk
  if ($LASTEXITCODE -ne 0) { Fail 'apksigner could not verify the APK' }
  $certs | Select-String 'Verifies|v2 scheme|v3 scheme|certificate DN|certificate SHA-256'
  if (($certs | Select-String 'DN: .*(TEST ONLY|Android Debug)')) { Fail 'signed with a test or debug key' }

  $pj = Get-Content package.json -Raw | ConvertFrom-Json
  New-Item -ItemType Directory -Force out | Out-Null
  $dest = "out\YAWA-ZONE-$($pj.version)-$($pj.chagy.androidVersionCode).apk"
  Copy-Item $apk $dest -Force
  $hash = (Get-FileHash $dest -Algorithm SHA256).Hash.ToLower()
  "$hash  $(Split-Path $dest -Leaf)" | Set-Content out\SHA256SUMS.txt
  Write-Host "`nDONE: $((Resolve-Path $dest).Path)" -ForegroundColor Green
  Write-Host "SHA-256 of the APK: $hash"
  Write-Host 'Upload this APK in the Solana dApp Publisher Portal (publish.solanamobile.com).'
} finally {
  # the passwords only ever lived in this window's memory
  Remove-Item Env:CHAGY_KEYSTORE_PASSWORD, Env:CHAGY_KEY_PASSWORD -ErrorAction SilentlyContinue
}
