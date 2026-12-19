@echo off
setlocal
cd /d "%~dp0"
if not exist tmp mkdir tmp
set "TEMP=%CD%\tmp"
set "TMP=%TEMP%"
set "TMPDIR=%TEMP%"
set "SQLITE_TMPDIR=%TEMP%"
set "NODE_DISABLE_COMPILE_CACHE=1"
if /i "%~1"=="test" (
  node --test tests/flow.test.js
) else (
  node server.js
)
