@echo off
setlocal
cd /d "%~dp0"
echo Starting KAYARD Frontend...
call npm run dev
endlocal
