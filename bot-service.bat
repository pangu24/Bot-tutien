@echo off
REM Bot Zalo Windows Service Script
REM Author: N Q D
REM Version: 1.0.0

setlocal enabledelayedexpansion

REM Configuration
set SERVICE_NAME=BotZaloService
set SERVICE_DISPLAY_NAME=Bot Zalo Service
set SERVICE_DESCRIPTION=Bot Zalo Automated Service
set NODE_PATH=node
set SCRIPT_PATH=%~dp0src\index.js
set LOG_PATH=%~dp0logs\service.log
set PID_FILE=%~dp0logs\service.pid

REM Create logs directory if not exists
if not exist "%~dp0logs" mkdir "%~dp0logs"

REM Function to log messages
:log
echo [%date% %time%] %~1 >> "%LOG_PATH%"
goto :eof

REM Function to check if service is running
:is_running
if exist "%PID_FILE%" (
    for /f %%i in (%PID_FILE%) do (
        tasklist /FI "PID eq %%i" 2>NUL | find /I "%%i" >NUL
        if !errorlevel! equ 0 (
            set RUNNING=1
        ) else (
            set RUNNING=0
        )
    )
) else (
    set RUNNING=0
)
goto :eof

REM Function to start service
:start_service
call :log "Starting Bot Zalo Service..."
call :is_running
if %RUNNING% equ 1 (
    call :log "Service is already running"
    echo Service is already running
    exit /b 1
)

REM Start the bot
start /B "%NODE_PATH%" "%SCRIPT_PATH%" > "%LOG_PATH%" 2>&1
echo %errorlevel% > "%PID_FILE%"

REM Wait a moment and check if it started successfully
timeout /t 3 /nobreak >nul
call :is_running
if %RUNNING% equ 1 (
    call :log "Service started successfully"
    echo Service started successfully
    exit /b 0
) else (
    call :log "Failed to start service"
    echo Failed to start service
    exit /b 1
)

REM Function to stop service
:stop_service
call :log "Stopping Bot Zalo Service..."
call :is_running
if %RUNNING% equ 0 (
    call :log "Service is not running"
    echo Service is not running
    exit /b 0
)

REM Kill the process
for /f %%i in (%PID_FILE%) do (
    taskkill /PID %%i /F >nul 2>&1
)
del "%PID_FILE%" >nul 2>&1

call :log "Service stopped"
echo Service stopped
exit /b 0

REM Function to restart service
:restart_service
call :log "Restarting Bot Zalo Service..."
call :stop_service
timeout /t 2 /nobreak >nul
call :start_service
goto :eof

REM Function to show service status
:status_service
call :is_running
if %RUNNING% equ 1 (
    echo Service is running
    for /f %%i in (%PID_FILE%) do echo PID: %%i
) else (
    echo Service is not running
)
goto :eof

REM Function to show service logs
:logs_service
if exist "%LOG_PATH%" (
    type "%LOG_PATH%"
) else (
    echo No logs found
)
goto :eof

REM Function to install as Windows Service (requires admin)
:install_service
call :log "Installing Bot Zalo Service..."
sc create "%SERVICE_NAME%" binPath= "%~f0 start" DisplayName= "%SERVICE_DISPLAY_NAME%" start= auto
if %errorlevel% equ 0 (
    sc description "%SERVICE_NAME%" "%SERVICE_DESCRIPTION%"
    call :log "Service installed successfully"
    echo Service installed successfully
    echo Use 'sc start %SERVICE_NAME%' to start the service
) else (
    call :log "Failed to install service"
    echo Failed to install service. Run as administrator.
)
goto :eof

REM Function to uninstall Windows Service
:uninstall_service
call :log "Uninstalling Bot Zalo Service..."
sc stop "%SERVICE_NAME%" >nul 2>&1
sc delete "%SERVICE_NAME%"
if %errorlevel% equ 0 (
    call :log "Service uninstalled successfully"
    echo Service uninstalled successfully
) else (
    call :log "Failed to uninstall service"
    echo Failed to uninstall service. Run as administrator.
)
goto :eof

REM Function to show help
:show_help
echo Bot Zalo Service Manager
echo.
echo Usage: %~nx0 [command]
echo.
echo Commands:
echo   start     - Start the bot service
echo   stop      - Stop the bot service
echo   restart   - Restart the bot service
echo   status    - Show service status
echo   logs      - Show service logs
echo   install   - Install as Windows Service (requires admin)
echo   uninstall - Uninstall Windows Service (requires admin)
echo   help      - Show this help message
echo.
echo Examples:
echo   %~nx0 start
echo   %~nx0 status
echo   %~nx0 install
echo.
goto :eof

REM Main script logic
if "%~1"=="" goto :show_help
if "%~1"=="start" goto :start_service
if "%~1"=="stop" goto :stop_service
if "%~1"=="restart" goto :restart_service
if "%~1"=="status" goto :status_service
if "%~1"=="logs" goto :logs_service
if "%~1"=="install" goto :install_service
if "%~1"=="uninstall" goto :uninstall_service
if "%~1"=="help" goto :show_help

echo Unknown command: %~1
goto :show_help
