@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo  بيفتح المثبت...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Setup.ps1"
if errorlevel 1 (
  echo.
  echo  حصلت مشكلة. اقرأ الرسالة فوق.
  pause
)
