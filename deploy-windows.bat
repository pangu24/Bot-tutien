@echo off
REM Zalo Bot Deployment Script for Windows
REM Usage: deploy-windows.bat [environment]

setlocal enabledelayedexpansion

set ENVIRONMENT=%1
if "%ENVIRONMENT%"=="" set ENVIRONMENT=production

set APP_NAME=zalo-bot
set APP_DIR=C:\opt\%APP_NAME%
set SERVICE_NAME=ZaloBot

echo 🚀 Starting Zalo Bot deployment for %ENVIRONMENT%...

REM Check if running as administrator
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo ❌ This script must be run as Administrator
    pause
    exit /b 1
)

REM Create application directory
echo 📁 Creating application directory...
if not exist "%APP_DIR%" mkdir "%APP_DIR%"

REM Install Node.js if not present
where node >nul 2>&1
if %errorLevel% neq 0 (
    echo 📦 Installing Node.js...
    powershell -Command "& {Invoke-WebRequest -Uri 'https://nodejs.org/dist/v20.11.0/node-v20.11.0-x64.msi' -OutFile 'nodejs.msi'}"
    msiexec /i nodejs.msi /quiet
    del nodejs.msi
    echo Please restart your command prompt and run this script again
    pause
    exit /b 0
)

REM Install MySQL if not present
where mysql >nul 2>&1
if %errorLevel% neq 0 (
    echo 📦 Installing MySQL Server...
    powershell -Command "& {Invoke-WebRequest -Uri 'https://dev.mysql.com/get/mysql-installer-community-8.0.35.0.msi' -OutFile 'mysql-installer.msi'}"
    msiexec /i mysql-installer.msi /quiet
    del mysql-installer.msi
    
    echo 🔒 Configuring MySQL...
    echo Please run MySQL configuration manually:
    echo 1. Set root password to: zalo_bot_root_password
    echo 2. Create database: zalo_bot
    echo 3. Create user: zalo_bot with password: zalo_bot_password
    echo 4. Grant all privileges on zalo_bot.* to zalo_bot@localhost
    echo.
    echo Or run these commands in MySQL:
    echo CREATE DATABASE IF NOT EXISTS zalo_bot CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    echo CREATE USER IF NOT EXISTS 'zalo_bot'@'localhost' IDENTIFIED BY 'zalo_bot_password';
    echo GRANT ALL PRIVILEGES ON zalo_bot.* TO 'zalo_bot'@'localhost';
    echo FLUSH PRIVILEGES;
    echo.
    pause
)

REM Copy application files
echo 📋 Copying application files...
xcopy /E /I /Y . "%APP_DIR%"

REM Install dependencies
echo 📦 Installing dependencies...
cd /d "%APP_DIR%"
call npm ci --omit=optional --legacy-peer-deps

REM Create required directories
echo 📁 Creating required directories...
if not exist "logs" mkdir logs
if not exist "assets\temp" mkdir assets\temp
if not exist "assets\resources\sticker" mkdir assets\resources\sticker
if not exist "assets\resources\gif" mkdir assets\resources\gif
if not exist "assets\data" mkdir assets\data
if not exist "assets\json-data" mkdir assets\json-data
if not exist "certs" mkdir certs

REM Create default config files if not exist
echo ⚙️  Setting up default configuration...
if not exist "assets\data\list_admin.json" echo [] > assets\data\list_admin.json
if not exist "assets\data\group_settings.json" echo {} > assets\data\group_settings.json
if not exist "assets\json-data\command.json" echo {"commands": []} > assets\json-data\command.json

REM Run MySQL setup script
echo 🔧 Setting up MySQL database...
if exist "setup-mysql.ps1" (
    powershell -ExecutionPolicy Bypass -File setup-mysql.ps1
    if %errorLevel% equ 0 (
        echo ✅ MySQL setup completed successfully
    ) else (
        echo ❌ MySQL setup failed
        pause
        exit /b 1
    )
) else (
    echo ⚠️  MySQL setup script not found, skipping...
)

REM Create Windows Service using NSSM
echo 🔧 Creating Windows Service...
where nssm >nul 2>&1
if %errorLevel% neq 0 (
    echo 📦 Installing NSSM...
    powershell -Command "& {Invoke-WebRequest -Uri 'https://nssm.cc/release/nssm-2.24.zip' -OutFile 'nssm.zip'}"
    powershell -Command "& {Expand-Archive -Path 'nssm.zip' -DestinationPath 'C:\nssm' -Force}"
    del nssm.zip
    set PATH=%PATH%;C:\nssm\nssm-2.24\win64
)

REM Remove existing service if exists
nssm stop %SERVICE_NAME% >nul 2>&1
nssm remove %SERVICE_NAME% confirm >nul 2>&1

REM Create new service
nssm install %SERVICE_NAME% "%APP_DIR%\src\index.js"
nssm set %SERVICE_NAME% AppDirectory "%APP_DIR%"
nssm set %SERVICE_NAME% AppParameters ""
nssm set %SERVICE_NAME% DisplayName "Zalo Bot Service"
nssm set %SERVICE_NAME% Description "Zalo Bot - Automated Chat Bot Service"
nssm set %SERVICE_NAME% Start SERVICE_AUTO_START
nssm set %SERVICE_NAME% AppStdout "%APP_DIR%\logs\service.log"
nssm set %SERVICE_NAME% AppStderr "%APP_DIR%\logs\service-error.log"
nssm set %SERVICE_NAME% AppRotateFiles 1
nssm set %SERVICE_NAME% AppRotateOnline 1
nssm set %SERVICE_NAME% AppRotateSeconds 86400
nssm set %SERVICE_NAME% AppRotateBytes 1048576

REM Set environment variables
nssm set %SERVICE_NAME% AppEnvironmentExtra NODE_ENV=%ENVIRONMENT%

REM Start the service
echo 🚀 Starting service...
nssm start %SERVICE_NAME%

REM Check service status
echo ✅ Checking service status...
timeout /t 5 /nobreak >nul
sc query %SERVICE_NAME% | find "RUNNING" >nul
if %errorLevel% equ 0 (
    echo ✅ Service is running successfully!
    sc query %SERVICE_NAME%
) else (
    echo ❌ Service failed to start. Checking logs...
    type "%APP_DIR%\logs\service-error.log"
    pause
    exit /b 1
)

REM Create PM2 ecosystem file
echo 📋 Creating PM2 ecosystem file...
(
echo module.exports = {
echo   apps: [{
echo     name: '%SERVICE_NAME%',
echo     script: 'src/index.js',
echo     cwd: '%APP_DIR%',
echo     instances: 1,
echo     autorestart: true,
echo     watch: false,
echo     max_memory_restart: '1G',
echo     env: {
echo       NODE_ENV: '%ENVIRONMENT%'
echo     },
echo     error_file: '%APP_DIR%/logs/err.log',
echo     out_file: '%APP_DIR%/logs/out.log',
echo     log_file: '%APP_DIR%/logs/combined.log',
echo     time: true
echo   }]
echo };
) > "%APP_DIR%\ecosystem.config.js"

echo 🎉 Deployment completed successfully!
echo 📊 Service status: sc query %SERVICE_NAME%
echo 📋 View logs: type "%APP_DIR%\logs\service.log"
echo 🔄 Restart service: nssm restart %SERVICE_NAME%
echo 🛑 Stop service: nssm stop %SERVICE_NAME%
echo 📁 Service directory: %APP_DIR%

pause
