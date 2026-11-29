@echo off
setlocal
cd /d "%~dp0"
if not defined HOST set "HOST=0.0.0.0"
if not defined PORT set "PORT=5182"
set "MRS_WEB_ROOT=%~dp0game"
set "MRS_DESKTOP_IDLE_MS="
"table-server.exe"
if errorlevel 1 pause
