@echo off
rem Rebuilds artifacts\Rando-Atlas.exe: frontend (Node) then the Windows binary (WSL cargo-xwin).
setlocal
cd /d "%~dp0"
set "PATH=%~dp0..\.rando-tools\node-v26.13.1-win-x64;%PATH%"

tasklist /fi "imagename eq Rando-Atlas.exe" | find /i "Rando-Atlas.exe" >nul && (
  echo Rando-Atlas.exe is running. Close it so the new build can replace it.
  goto :fail
)

echo === Building frontend ===
call npm run build || goto :fail

echo === Building Windows exe ===
wsl.exe bash ./scripts/build-windows.sh || goto :fail

echo.
echo Done: %~dp0artifacts\Rando-Atlas.exe
if "%~1"=="" pause
exit /b 0

:fail
echo.
echo BUILD FAILED
if "%~1"=="" pause
exit /b 1
