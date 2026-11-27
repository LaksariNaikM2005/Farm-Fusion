@echo off
title Farm Fusion 2.0 Control Center
echo ========================================================
echo    🌾 Starting Farm Fusion 2.0 Full-Stack Platform...
echo ========================================================

:: Change directory to workspace root
cd /d "%~dp0"

:: Check and Start MongoDB if not listening on 27017
echo [1/4] Checking MongoDB Database...
powershell -NoProfile -Command "if (-not (Test-NetConnection -ComputerName 127.0.0.1 -Port 27017 -InformationLevel Quiet)) { start-process 'C:\Program Files\MongoDB\Server\9.0\bin\mongod.exe' -ArgumentList '--dbpath \"data\db\" --logpath \"data\mongod.log\" --port 27017' }"

:: Start Express Backend Server on port 4000
echo [2/4] Launching Express Backend Server (Port 4000)...
start "Farm Fusion Backend (Port 4000)" cmd /k "cd /d \"%~dp0backend\" && npm run dev"

:: Start FastAPI AI Microservice on port 8000
echo [3/4] Launching FastAPI AI Microservice (Port 8000)...
start "Farm Fusion AI Service (Port 8000)" cmd /k "cd /d \"%~dp0ai-service\" && .\.venv\Scripts\python -m uvicorn src.main:app --port 8000"

:: Start Vite React Frontend on port 8098
echo [4/4] Launching Vite Frontend Dev Server (Port 8098)...
start "Farm Fusion Frontend (Port 8098)" cmd /k "cd /d \"%~dp0frontend\" && npm run dev"

echo.
echo ========================================================
echo    ✅ All Farm Fusion 2.0 services launched!
echo ========================================================
echo    🌐 Frontend Web App:     http://localhost:8098
echo    🔌 Backend REST API:     http://localhost:4000/api/v1
echo    🤖 AI Microservice:      http://localhost:8000
echo    🗄️ MongoDB Database:     mongodb://localhost:27017
echo ========================================================
echo.

:: Open browser automatically
start http://localhost:8098

pause
