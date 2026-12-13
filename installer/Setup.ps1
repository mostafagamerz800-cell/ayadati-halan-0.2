# ============================================================
#  عيادتي حالا — تثبيت مساعد العيادة على جهاز ويندوز
#  ملف واحد، دبل كليك، ومن غير صلاحيات أدمن ومن غير Python.
#  كل الملفات بتتحط في: %LOCALAPPDATA%\AyadatiHalan
# ============================================================
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Root      = Join-Path $env:LOCALAPPDATA 'AyadatiHalan'
$Here      = Split-Path -Parent $MyInvocation.MyCommand.Path
$AppSrc    = Join-Path $Here 'app'
$Log       = Join-Path $Root 'install.log'
$Port      = 8777
$GgufBytes = 1929902624
$WhisperBytes = 248203797

# الموديلات (روابط درايف عامة، مش محتاجة حساب)
$GgufUrl = 'https://drive.usercontent.google.com/download?id=1bcbiWTp1rLQNij5ziL8Fdk5X6mMAWK4S&export=download&confirm=t'
$WhisperParts = @(
  '14V1fm3K_W5cW2zJZVoq7gU7l9P4jNmXi',
  '1l8ezc1WuIv8pm2_VnpQZDS-7Z9JKldXm',
  '1_aYr4MgIoqu9zuz8C9CyEEqf44erXLB_',
  '1D2EVI_CG6Hk6VBFJDa1Ewuu7dsr8dp-e',
  '1lkzn_tMYFuHYd9QDkoCCvRPyZ0awRUxh',
  '19rSfbbduTU7wQiP2NT1aulYIZcYSVYb5',
  '1xUQdWRS4ZUzY17UV_00DHhwEVAP0Taxq',
  '1v0N72CHrNqBEG_kvexjifHhTwu6Tqb7z',
  '10-cOTtt-bGRJP4FYD1uXaskF_zr1JkKU',
  '1-mYQqd3W2cmKfN5J4ZJp6uYVIa6rXnH_',
  '1-wQaowkRwnGv3NqU08OzWBnKxnuGvDmY'
)
$PyUrl     = 'https://www.python.org/ftp/python/3.11.9/python-3.11.9-embed-amd64.zip'
$PipUrl    = 'https://bootstrap.pypa.io/get-pip.py'
$LlamaUrl  = 'https://github.com/ggml-org/llama.cpp/releases/download/b13171/llama-b13171-bin-win-cpu-x64.zip'

function Say($text, $color) {
  if (-not $color) { $color = 'Gray' }
  Write-Host $text -ForegroundColor $color
}
function Step($n, $text) {
  Write-Host ""
  Write-Host "[$n/7] $text" -ForegroundColor Cyan
}
function Fail($text, $hint) {
  Write-Host ""
  Write-Host "  [X] $text" -ForegroundColor Red
  if ($hint) { Write-Host "      $hint" -ForegroundColor Yellow }
  Write-Host ""
  Write-Host "  التفاصيل في: $Log" -ForegroundColor DarkGray
  Write-Host ""
  Read-Host "  دوس Enter عشان تقفل"
  exit 1
}
function Note($text) { Write-Host "      $text" -ForegroundColor DarkGray }

try { New-Item -ItemType Directory -Force -Path $Root | Out-Null } catch {}
try {
  Start-Transcript -Path $Log -Append -Force | Out-Null
} catch {}

# ------------------------------------------------------------
Write-Host ""
Write-Host "==================================================" -ForegroundColor Green
Write-Host "   عيادتي حالا — تثبيت مساعد العيادة" -ForegroundColor Green
Write-Host "   الموديل بيشتغل على الجهاز ده، ومش بيطلع منه" -ForegroundColor Green
Write-Host "==================================================" -ForegroundColor Green

# ------------------------------------------------------------
#  فحوصات قبل أي تحميل
# ------------------------------------------------------------
Step 1 'بيتأكد من الجهاز والنت والمساحة'

if (-not [Environment]::Is64BitOperatingSystem) {
  Fail 'البرنامج ده بيشتغل على ويندوز 64-bit بس.' 'لو الجهاز 32-bit مش هيشيل الموديل.'
}
Note "ويندوز: $([Environment]::OSVersion.VersionString)"

$curl = Get-Command curl.exe -ErrorAction SilentlyContinue
if (-not $curl) {
  Fail 'مش لاقي curl.exe على الجهاز.' 'محتاج ويندوز 10 نسخة 1803 أو أحدث (تحديث ويندوز بيجيبها).'
}
Note 'أداة التحميل: curl.exe (موجودة في ويندوز)'

$drive = (Get-Item $env:LOCALAPPDATA).PSDrive.Name
$freeGB = [math]::Round((Get-PSDrive $drive).Free / 1GB, 1)
if ($freeGB -lt 6) {
  Fail "المساحة الحرة قليلة: $freeGB جيجا." 'محتاج 6 جيجا على الأقل (الموديل لوحده 1.9 جيجا).'
}
Note "مساحة حرة: $freeGB جيجا"

try {
  $null = Invoke-WebRequest -Uri 'https://www.python.org' -Method Head -TimeoutSec 15 -UseBasicParsing
  Note 'النت شغال'
} catch {
  Fail 'مفيش نت، أو النت مقطوع.' 'وصّل الجهاز بالنت وجرب تاني. التحميل بيكمل من حيث وقف، مش من الأول.'
}

$portBusy = $false
try {
  $listener = New-Object -TypeName System.Net.Sockets.TcpListener -ArgumentList @([System.Net.IPAddress]::Any, $Port)
  $listener.Start()
  $listener.Stop()
} catch {
  $portBusy = $true
}
if ($portBusy) {
  Fail "البورت $Port مشغول ببرنامج تاني." 'اقفل البرنامج اللي واخده أو أعد تشغيل الجهاز وجرب تاني.'
}
Note "البورت $Port فاضي"

if (-not (Test-Path $AppSrc)) {
  Fail 'ملفات البرنامج ناقصة (مجلد app).' 'فك ضغط الـzip كامل الأول، وبعدين دوس Setup.bat.'
}

# ------------------------------------------------------------
Step 2 'بيسطّب بايثون خاص بالبرنامج (من غير ما يلمس بايثون اللي على الجهاز)'
$Runtime = Join-Path $Root 'runtime'
$PyExe   = Join-Path $Runtime 'python.exe'
if (Test-Path $PyExe) {
  Note 'بايثون متسطّب بالفعل'
} else {
  $pyZip = Join-Path $Root 'python-embed.zip'
  & curl.exe -L --retry 5 --retry-delay 3 --fail -o "$pyZip" "$PyUrl"
  if ($LASTEXITCODE -ne 0) { Fail 'تحميل بايثون فشل.' 'اتأكد من النت وجرب تاني.' }
  Expand-Archive -Path $pyZip -DestinationPath $Runtime -Force
  Remove-Item $pyZip -Force

  $pth = Get-ChildItem $Runtime -Filter 'python*._pth' | Select-Object -First 1
  if (-not $pth) { Fail 'ملف إعداد بايثون مش موجود.' 'جرب تاني، ولو كرر، ابعت الرسالة دي.' }
  @('python311.zip', '.', 'Lib\site-packages', 'import site') | Set-Content -Path $pth.FullName -Encoding ASCII
  New-Item -ItemType Directory -Force -Path (Join-Path $Runtime 'Lib\site-packages') | Out-Null
  Note 'بايثون جاهز'
}

# ------------------------------------------------------------
Step 3 'بيسطّب مكتبة تحويل الصوت (أول مرة بس، حوالي 150 ميجا)'
$marker = Join-Path $Runtime 'Lib\site-packages\faster_whisper'
if (Test-Path $marker) {
  Note 'المكتبة متسطّبة بالفعل'
} else {
  $pip = Join-Path $Root 'get-pip.py'
  if (-not (Test-Path (Join-Path $Runtime 'Lib\site-packages\pip'))) {
    & curl.exe -L --retry 5 --retry-delay 3 --fail -o "$pip" "$PipUrl"
    if ($LASTEXITCODE -ne 0) { Fail 'تحميل أداة pip فشل.' 'اتأكد من النت وجرب تاني.' }
    & $PyExe "$pip" --no-warn-script-location
    if ($LASTEXITCODE -ne 0) { Fail 'تسطيب pip فشل.' 'لو مضاد الفيروسات وقف العملية، اعمل استثناء للمجلد وجرب تاني.' }
    Remove-Item $pip -Force -ErrorAction SilentlyContinue
  }
  & $PyExe -m pip install --no-warn-script-location --retries 5 --timeout 60 faster-whisper==1.2.1
  if ($LASTEXITCODE -ne 0) {
    Fail 'تسطيب مكتبة تحويل الصوت فشل.' 'اتأكد من النت. لو مضاد الفيروسات هو اللي وقفها، اعمل استثناء لمجلد البرنامج وجرب تاني.'
  }
  Note 'المكتبة جاهزة'
}

# ------------------------------------------------------------
Step 4 'بينزّل محرك الموديل (llama.cpp)'
$Bin = Join-Path $Root 'bin'
$Llama = Join-Path $Bin 'llama-server.exe'
if (Test-Path $Llama) {
  Note 'المحرك موجود'
} else {
  New-Item -ItemType Directory -Force -Path $Bin | Out-Null
  $z = Join-Path $Root 'llama.zip'
  & curl.exe -L --retry 5 --retry-delay 3 --fail -o "$z" "$LlamaUrl"
  if ($LASTEXITCODE -ne 0) { Fail 'تحميل المحرك فشل.' 'اتأكد من النت وجرب تاني.' }
  $tmp = Join-Path $Root 'llama_tmp'
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
  Expand-Archive -Path $z -DestinationPath $tmp -Force
  Get-ChildItem $tmp -Recurse -Include *.exe, *.dll | ForEach-Object { Copy-Item $_.FullName $Bin -Force }
  Remove-Item $tmp -Recurse -Force
  Remove-Item $z -Force
  if (-not (Test-Path $Llama)) {
    Fail 'المحرك مش موجود بعد فك الضغط.' 'مضاد الفيروسات ممكن يكون شاله. اعمل استثناء للمجلد وجرب تاني.'
  }
  Note 'المحرك جاهز'
}

# ------------------------------------------------------------
Step 5 'بينزّل موديل الرد (1.9 جيجا — أطول خطوة، ولو النت قطع بيكمل من حيث وقف)'
$Models = Join-Path $Root 'models'
New-Item -ItemType Directory -Force -Path $Models | Out-Null
$Gguf = Join-Path $Models 'ayadati-halan-v3-Q4_K_M.gguf'
if ((Test-Path $Gguf) -and ((Get-Item $Gguf).Length -eq $GgufBytes)) {
  Note 'موديل الرد موجود'
} else {
  Note 'لو النت قطع، شغّل Setup.bat تاني وهو هيكمل من نفس المكان.'
  & curl.exe -L -C - --retry 8 --retry-delay 5 --fail -o "$Gguf" "$GgufUrl"
  if ($LASTEXITCODE -ne 0) {
    Fail 'تحميل موديل الرد وقف.' 'شغّل Setup.bat تاني — التحميل بيكمل من حيث وقف، مش من الأول.'
  }
  $size = (Get-Item $Gguf).Length
  if ($size -ne $GgufBytes) {
    Fail "حجم موديل الرد غلط: $size بايت بدل $GgufBytes." 'امسح الملف اللي في models وشغّل Setup.bat تاني.'
  }
  Note 'موديل الرد جاهز'
}

# ------------------------------------------------------------
Step 6 'بينزّل موديل تحويل الصوت (240 ميجا)'
$WhisperDir = Join-Path $Models 'whisper-small-arazn-ct2'
$WhisperBin = Join-Path $WhisperDir 'model.bin'
if ((Test-Path $WhisperBin) -and ((Get-Item $WhisperBin).Length -eq $WhisperBytes)) {
  Note 'موديل التحويل موجود'
} else {
  $tmpParts = Join-Path $Root 'parts'
  New-Item -ItemType Directory -Force -Path $tmpParts | Out-Null
  $i = 0
  foreach ($id in $WhisperParts) {
    $name = 'part-{0:d2}' -f $i
    $path = Join-Path $tmpParts $name
    $url = "https://drive.usercontent.google.com/download?id=$id&export=download&confirm=t"
    Note "جزء $($i+1) من $($WhisperParts.Count)"
    & curl.exe -L -C - --retry 6 --retry-delay 4 --fail -o "$path" "$url"
    if ($LASTEXITCODE -ne 0) {
      Fail "تحميل جزء $($i+1) من موديل التحويل فشل." 'شغّل Setup.bat تاني — بيكمل من حيث وقف.'
    }
    $i++
  }
  $zipPath = Join-Path $Root 'whisper.zip'
  if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
  $all = Get-ChildItem $tmpParts -Filter 'part-*' | Sort-Object Name | ForEach-Object { $_.FullName }
  $out = [System.IO.File]::Create($zipPath)
  try {
    foreach ($f in $all) {
      $in = [System.IO.File]::OpenRead($f)
      try { $in.CopyTo($out) } finally { $in.Close() }
    }
  } finally { $out.Close() }
  Expand-Archive -Path $zipPath -DestinationPath $Models -Force
  Remove-Item $zipPath -Force
  Remove-Item $tmpParts -Recurse -Force
  if (-not ((Test-Path $WhisperBin) -and ((Get-Item $WhisperBin).Length -eq $WhisperBytes))) {
    Fail 'موديل التحويل مش سليم بعد فك الضغط.' 'امسح مجلد models\whisper-small-arazn-ct2 وشغّل Setup.bat تاني.'
  }
  Note 'موديل التحويل جاهز'
}

# ------------------------------------------------------------
Step 7 'بيكمّل البرنامج ويظبط الاختصارات'
Copy-Item (Join-Path $AppSrc '*') $Root -Recurse -Force
if (-not (Test-Path (Join-Path $Root 'server.py'))) {
  Fail 'نسخ ملفات البرنامج فشل.' 'اتأكد إن الـzip اتفك كامل (مجلد app موجود).'
}

# ملف تشغيل سريع
$startBat = Join-Path $Root 'Start-Ayadati.bat'
@"
@echo off
chcp 65001 >nul
cd /d "%~dp0"
start "" "%~dp0runtime\pythonw.exe" "%~dp0server.py"
timeout /t 3 >nul
start "" "http://127.0.0.1:$Port/"
"@ | Set-Content -Path $startBat -Encoding ASCII

# اختصار على الديسكتوب
try {
  $ws = New-Object -ComObject WScript.Shell
  $lnkPath = Join-Path ([Environment]::GetFolderPath('Desktop')) 'عيادتي حالا - مساعد العيادة.lnk'
  $lnk = $ws.CreateShortcut($lnkPath)
  $lnk.TargetPath = $startBat
  $lnk.WorkingDirectory = $Root
  $lnk.WindowStyle = 7
  $lnk.Description = 'مساعد العيادة — الرد وتحويل الكلام'
  $lnk.Save()
  Note 'اختصار على الديسكتوب'
} catch {
  Note 'الاختصار اتعملش، بس هتلاقي Start-Ayadati.bat في المجلد'
}

# تشغيل تلقائي مع الويندوز (بدون أدمن)
try {
  $runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
  $cmd = '"' + (Join-Path $Root 'runtime\pythonw.exe') + '" "' + (Join-Path $Root 'server.py') + '"'
  New-ItemProperty -Path $runKey -Name 'AyadatiHalan' -Value $cmd -PropertyType String -Force | Out-Null
  Note 'هيشتغل لوحده مع بداية تشغيل الجهاز'
} catch {
  Note 'التشغيل التلقائي اتعملش — تقدر تشغله من الاختصار'
}

# ------------------------------------------------------------
Write-Host ""
Write-Host "==================================================" -ForegroundColor Green
Write-Host "   التثبيت خلص" -ForegroundColor Green
Write-Host "==================================================" -ForegroundColor Green

Say 'بشغّل البرنامج دلوقتي...'
try {
  Start-Process -FilePath (Join-Path $Root 'runtime\pythonw.exe') -ArgumentList "`"$(Join-Path $Root 'server.py')`"" -WorkingDirectory $Root
} catch {}

$ready = $false
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Seconds 2
  try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/health" -TimeoutSec 3 -UseBasicParsing
    if ($r.StatusCode -eq 200) { $ready = $true; break }
  } catch {}
}

if (-not $ready) {
  Say ''
  Say '  [!] البرنامج مش بيرد. شوف الملف ده:' 'Yellow'
  Say "      $Root\server.log" 'Yellow'
  Say '      وابعت آخر سطور منه.' 'Yellow'
} else {
  $ips = @()
  try {
    $ips = [System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
      Where-Object { $_.AddressFamily -eq 'InterNetwork' } |
      ForEach-Object { $_.IPAddressToString } | Where-Object { $_ -notlike '127.*' }
  } catch {}

  Write-Host ""
  Say '  البرنامج شغال. افتح من الموبايل (نفس الواي فاي):' 'White'
  foreach ($ip in $ips) { Say "      http://${ip}:$Port" 'Green' }
  Say ''
  Say "  ومن نفس الجهاز: http://127.0.0.1:$Port" 'Gray'
  Say ''
  Say '  المرة الجاية: دوس على اختصار «عيادتي حالا - مساعد العيادة» على الديسكتوب،' 'Gray'
  Say '  أو هتلاقيه شغال لوحده بعد ما الجهاز يشتغل.' 'Gray'
  Say ''
  Say '  لو الموبايل مش بيفتح العنوان: اسمح للبرنامج في جدار الحماية (Firewall)' 'Yellow'
  Say '  مرة واحدة — دي الحاجة الوحيدة اللي محتاجة صلاحيات أدمن.' 'Yellow'
  try { Start-Process "http://127.0.0.1:$Port/" } catch {}
}

try { Stop-Transcript | Out-Null } catch {}
Write-Host ""
Read-Host "  دوس Enter عشان تقفل الشباك"
