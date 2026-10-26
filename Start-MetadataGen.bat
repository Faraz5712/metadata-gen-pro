@echo off
TITLE MetaStock AI — World-Class Microstock Metadata Studio
COLOR 0B

echo ===============================================================
echo          METASTOCK AI - MICROSTOCK METADATA STUDIO
echo      Optimized for Adobe Stock, Shutterstock, and Vecteezy
echo ===============================================================
echo.

:: Check Node.js
where node >nul 2>nul
if %errorlevel% neq 0 (
    echo [ERROR] Node.js is not found in PATH!
    echo Please install Node.js from https://nodejs.org
    pause
    exit /b
)

echo [*] Starting MetaStock AI Backend and Frontend...
echo [*] Opening your browser at http://localhost:5173...
echo.

:: Open browser after 2 seconds
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:5173"

:: Run both server and client concurrently
npm run dev

pause
