/*@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@
                   _ooOoo_
                  o8888888o
                  88" . "88
                  (| -_- |)
                  O\  =  /O
               ____/`---'\____
             .'  \\|     |//  `.
            /  \\|||  :  |||//  \
           /  _||||| -:- |||||-  \
           |   | \\\  -  /// |   |
           | \_|  ''\---/''  |   |
           \  .-\__  `-`  ___/-. /
         ___`. .'  /--.--\  `. . __
      ."" '<  `.___\_<|>_/___.'  >'"". 
     | | :  `- \`.;`\ _ /`;.`/ - ` : | |
     \  \ `-.   \_ __\ /__ _/   .-` /  /
======`-.____`-.___\_____/___.-`____.-'======
                   `=---='
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  PHẬT ĐỘ, CODE Không LỖI, TỐI ƯU Không BUG
            DEVELOPER: SBT
@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@*/

import { spawn } from 'child_process';
import path from 'path';
import os from 'os';
import { ensureLogFiles, logManagerBot } from './src/utils/io-json.js';

let botProcess;

// Detect operating system and set appropriate command
function getCommand() {
    const platform = os.platform();
    
    if (platform === 'win32') {
        // Windows
        return {
            command: path.join('C:', 'Windows', 'System32', 'cmd.exe'),
            args: ['/c', 'npm start'],
            shell: true
        };
    } else {
        // Linux, macOS, and other Unix-like systems
        return {
            command: 'npm',
            args: ['start'],
            shell: false
        };
    }
}

function startBot() {
    const { command, args, shell } = getCommand();
    
    try {
        botProcess = spawn(command, args, {
            detached: true,
            stdio: 'ignore',
            shell: shell,
            cwd: process.cwd()
        });
        
        attachBotEvents(botProcess);
        botProcess.unref();
        logManagerBot('Bot started');
        console.log('Bot started');
    } catch (err) {
        logManagerBot(`Failed to start bot: ${err.message}`);
        console.error('Failed to start bot:', err.message);
        // Retry after 5 seconds
        setTimeout(() => {
            startBot();
        }, 5000);
    }
}

function stopBot() {
    if (botProcess && botProcess.pid) {
        try {
            const platform = os.platform();
            
            if (platform === 'win32') {
                // Windows: Kill the process tree
                spawn('taskkill', ['/pid', botProcess.pid, '/t', '/f'], {
                    stdio: 'ignore'
                });
            } else {
                // Linux/macOS: Kill the process group
                process.kill(-botProcess.pid, 'SIGTERM');
            }
            
            logManagerBot('Bot stopped');
            console.log('Bot stopped');
        } catch (err) {
            logManagerBot(`Failed to stop bot: ${err.message}`);
            console.log('Failed to stop bot:', err.message);
        }
    } else {
        logManagerBot('Failed to stop bot: invalid PID');
        console.log('Failed to stop bot: invalid PID');
    }
}

function restartBot() {
    stopBot();
    setTimeout(() => {
        startBot();
        logManagerBot('Bot restarted');
        console.log('Bot restarted');
    }, 2000);
}

// Initialize log files
ensureLogFiles();

// Start the bot
startBot();

function attachBotEvents(botProcess) {
    botProcess.on('error', (err) => {
        logManagerBot(`Bot gặp lỗi: ${err.message}`);
        console.error('Lỗi bot:', err.message);
        setTimeout(() => {
            restartBot();
        }, 5000);
    });

    botProcess.on('exit', (code, signal) => {
        logManagerBot(`Bot đã thoát với mã: ${code}, signal: ${signal}`);
        console.log('Bot đã thoát:', code, signal);
        
        // Only restart if it's not a manual exit
        if (code !== 0 && signal !== 'SIGTERM') {
            setTimeout(() => {
                restartBot();
            }, 5000);
        }
    });
}

// Auto-restart every 30 minutes (optional)
setInterval(() => {
    // Uncomment the line below to enable auto-restart
    // restartBot();
}, 1800000); // 30 minutes

// Handle process signals
process.on('SIGINT', () => {
    logManagerBot('Bot stopped by user (SIGINT)');
    console.log('Bot stopped by user (SIGINT)');
    stopBot();
    process.exit(0);
});

process.on('SIGTERM', () => {
    logManagerBot('Bot stopped (SIGTERM)');
    console.log('Bot stopped (SIGTERM)');
    stopBot();
    process.exit(0);
});

process.on('SIGUSR2', () => {
    logManagerBot('Bot restart requested (SIGUSR2)');
    console.log('Bot restart requested (SIGUSR2)');
    restartBot();
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
    logManagerBot(`Uncaught Exception: ${err.message}`);
    console.error('Uncaught Exception:', err);
    restartBot();
});

process.on('unhandledRejection', (reason, promise) => {
    logManagerBot(`Unhandled Rejection: ${reason}`);
    console.error('Unhandled Rejection at:', promise, 'reason:', reason);
    restartBot();
});

// Graceful shutdown
process.on('exit', () => {
    logManagerBot('Bot process exiting');
    console.log('Bot process exiting');
});

// Keep the process alive
process.stdin.resume();
