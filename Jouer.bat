@echo off
cd /d "%~dp0"
title Deep Drift
where node >nul 2>nul
if errorlevel 1 if exist "%ProgramFiles%\nodejs\node.exe" set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js n'est pas installe sur ce PC.
  echo Telechargez la version LTS sur https://nodejs.org, installez-la,
  echo puis double-cliquez de nouveau sur ce fichier.
  start "" https://nodejs.org/fr/download
  pause
  exit /b 1
)
if not exist node_modules (
  echo Premiere installation, une minute environ...
  call npm.cmd install
  if errorlevel 1 (
    echo L'installation a echoue. Copiez le message ci-dessus et envoyez-le.
    pause
    exit /b 1
  )
)
echo Le jeu s'ouvre dans le navigateur. Gardez cette fenetre ouverte pendant la partie.
call npm.cmd run dev -- --open
pause
