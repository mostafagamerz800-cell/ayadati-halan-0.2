# يبني حزمة التسطيب اللي بتوصل للدكتور
# الاستخدام:  powershell -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$repo = Split-Path -Parent $here
$dist = Join-Path $here 'dist'
$stage = Join-Path $dist 'Ayadati-Setup'

if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force -Path $stage | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stage 'app') | Out-Null

Copy-Item (Join-Path $here 'Setup.ps1') $stage
Copy-Item (Join-Path $here 'Setup.bat') $stage
Copy-Item (Join-Path $here 'README.txt') $stage

# التطبيق نفسه: الجسر وملفاته
$app = Join-Path $repo 'bridge'
Copy-Item (Join-Path $app '*') (Join-Path $stage 'app') -Recurse -Force
Remove-Item (Join-Path $stage 'app\__pycache__') -Recurse -Force -ErrorAction SilentlyContinue

$zip = Join-Path $dist 'Ayadati-Setup.zip'
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip -Force
Write-Host "تم: $zip"
Write-Host ("الحجم: {0:N0} بايت" -f (Get-Item $zip).Length)
