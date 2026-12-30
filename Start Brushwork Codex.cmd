@echo off
rem Updates Brushwork Codex to the latest version, then starts the local app.
rem Double-click this file, or the desktop shortcut made by "Make Desktop Shortcut.cmd".
setlocal
title Brushwork Codex
cd /d "%~dp0"

where git >nul 2>nul
if errorlevel 1 (
  echo Git was not found, so the app cannot check for updates. Starting the version you have.
  goto install
)

echo Checking for updates...
git pull --ff-only
if errorlevel 1 (
  echo.
  echo Could not update: you may be offline, or files here have been changed by hand.
  echo Starting the version you have.
  echo.
)

:install
where bun >nul 2>nul
if errorlevel 1 (
  echo Bun was not found. Install it from https://bun.sh and try again.
  pause
  exit /b 1
)

rem Installs anything an update added. Quick when there is nothing new.
call bun install --frozen-lockfile
if errorlevel 1 call bun install
if errorlevel 1 (
  echo.
  echo Installing the app's packages failed. The messages above say why.
  pause
  exit /b 1
)

echo.
echo Starting Brushwork Codex. It opens in your browser.
echo Keep this window open while you use it; close it to stop the app.
echo.
call bun run app

echo.
echo Brushwork Codex has stopped.
pause
