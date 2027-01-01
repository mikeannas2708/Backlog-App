@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js fehlt. Bitte zuerst von https://nodejs.org installieren. & pause & exit /b 1)
if not exist node_modules call npm install --omit=dev || (echo Die Installation ist fehlgeschlagen. & pause & exit /b 1)
start "" cmd /c "timeout /t 3 >nul & start http://localhost:3000"
call npm start
pause
