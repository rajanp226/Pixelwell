@echo off
rem Pocketnimbus: start a small local web server and open the site in your browser.
rem Needs nothing installed: it uses PowerShell, which comes with Windows.
setlocal
cd /d "%~dp0"
title Pocketnimbus
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\serve.ps1" -Root "%~dp0."
if errorlevel 1 (
  echo.
  echo The local server could not start. You can also open index.html directly.
  pause
)
endlocal
