@echo off
cd /d "%~dp0"
title SurakshaSaathi Development Server
echo ==========================================================
echo       SurakshaSaathi PWA - Development Server
echo ==========================================================
echo.
echo The app and Azure Speech proxy will run on http://localhost:5173
echo.
call npm run dev
pause
