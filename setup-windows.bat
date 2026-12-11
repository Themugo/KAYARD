@echo off
setlocal
:: =====================================================================
::  KAYARD — Windows Development Setup
::  Run once from the KAYARD-main root folder in CMD
::  Usage: setup-windows.bat
:: =====================================================================

echo.
echo ================================================
echo   KAYARD — Windows Development Setup
echo ================================================
echo.

if not exist package.json (
    echo ERROR: Run this script from the KAYARD-main repository root.
    exit /b 1
)
if not exist backend\package.json (
    echo ERROR: backend\package.json was not found.
    exit /b 1
)

where node >nul 2>nul
if errorlevel 1 (
    echo ERROR: Node.js is required. Use Node 22.22.2 or newer.
    exit /b 1
)

for /f "tokens=1" %%V in ('node -p "process.versions.node"') do set NODE_VERSION=%%V
for /f "tokens=1-3 delims=." %%A in ("%NODE_VERSION%") do (
    set NODE_MAJOR=%%A
    set NODE_MINOR=%%B
    set NODE_PATCH=%%C
)
if %NODE_MAJOR% LSS 22 (
    echo ERROR: KAYARD requires Node.js 22.22.2 or newer. Detected %NODE_VERSION%.
    exit /b 1
)
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% LSS 22 (
    echo ERROR: KAYARD requires Node.js 22.22.2 or newer. Detected %NODE_VERSION%.
    exit /b 1
)
if %NODE_MAJOR% EQU 22 if %NODE_MINOR% EQU 22 if %NODE_PATCH% LSS 2 (
    echo ERROR: KAYARD requires Node.js 22.22.2 or newer. Detected %NODE_VERSION%.
    exit /b 1
)

echo [1/3] Installing backend dependencies with npm ci...
cd /d "%~dp0backend"
call npm ci
if errorlevel 1 exit /b 1
cd /d "%~dp0"

echo [2/3] Installing frontend dependencies with npm ci...
call npm ci
if errorlevel 1 exit /b 1

echo [3/3] Environment configuration reminder...
echo.
echo   Backend environment: copy backend\.env.example to backend\.env
if not exist backend\.env (
    echo   backend\.env does not exist yet. Create it and configure real local values.
)
echo   Frontend environment: create .env.local with VITE_API_URL and, when Realtime is enabled,
echo   VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
echo.
echo   Local frontend: http://localhost:3000
echo   Local backend:  http://localhost:5000
echo.
echo Setup complete.
endlocal
