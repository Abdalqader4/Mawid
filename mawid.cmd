@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist tmp mkdir tmp
if not exist tmp\ exit /b 1
set "TEMP=%CD%\tmp"
set "TMP=%TEMP%"
set "TMPDIR=%TEMP%"
set "SQLITE_TMPDIR=%TEMP%"
set "NODE_DISABLE_COMPILE_CACHE=1"
if /i "%~1"=="test" (
  node --test tests/flow.test.js
) else if /i "%~1"=="browser" (
  node tests/browser.js
) else if /i "%~1"=="restore" (
  node restore.js
) else if /i "%~1"=="backup" (
  node backup.js
) else if "%~1"=="demo" (
  node server.js --demo
) else if "%~1"=="" (
  node server.js
) else (
  echo Usage: mawid.cmd [demo^|test^|browser^|backup^|restore]
  exit /b 2
)
exit /b %errorlevel%
