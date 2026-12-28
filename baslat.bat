@echo off
chcp 65001 >nul
title Kule - AR masa ustu jenga
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js bulunamadi.
  echo   https://nodejs.org adresinden Node.js 20 veya uzerini kurup tekrar deneyin.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\esbuild\package.json" (
  echo   Ilk kurulum: bagimliliklar yukleniyor, bu bir kez yapilir...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo   npm install basarisiz oldu. Internet baglantinizi kontrol edin.
    pause
    exit /b 1
  )
)

node build.mjs
if errorlevel 1 (
  echo   Derleme basarisiz oldu.
  pause
  exit /b 1
)

node server.mjs %*
if errorlevel 1 pause
