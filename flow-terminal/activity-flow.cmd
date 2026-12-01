@echo off
rem Ban Windows cua activity-flow: mo website SmartCare PC tren localhost kem terminal theo doi, dung backend that cua nhom.
rem Chay: bam dup file nay, hoac go  flow-terminal\activity-flow.cmd  trong thu muc du an.
rem Backend khac:  flow-terminal\activity-flow.cmd --backend http://localhost:8083
setlocal
chcp 65001 >nul
pushd "%~dp0.."

where node >nul 2>&1
if errorlevel 1 (
  echo Node.js is not installed. Install Node.js 22.12 or newer from https://nodejs.org and run this again.
  goto fail
)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)"
if errorlevel 1 (
  echo This needs Node.js 22.12 or newer. Install the LTS version from https://nodejs.org and run this again.
  goto fail
)

if not exist "node_modules\vite\package.json" (
  echo First run: installing packages with npm ci ...
  call npm ci
  if errorlevel 1 goto fail
)

rem Cua so cmd cu (conhost): noi cua so cho vua ca so do 96 x 53. Windows Terminal thi tu chinh co chu (Ctrl -).
if not defined WT_SESSION mode con: cols=100 lines=56 >nul 2>&1

node flow-terminal\start.mjs --open --backend https://smartcarepc.pages.dev %*
if errorlevel 1 goto fail
popd
endlocal
exit /b 0

:fail
popd
echo.
pause
endlocal
exit /b 1
