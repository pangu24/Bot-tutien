-- MySQL initialization script for Zalo Bot
-- This script runs when the MySQL container starts for the first time

-- Create database if not exists
CREATE DATABASE IF NOT EXISTS zalo_bot CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Use the database
USE zalo_bot;

-- Create users table
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id VARCHAR(50) UNIQUE NOT NULL,
    username VARCHAR(100) NOT NULL,
    balance DECIMAL(28,2) DEFAULT 0.00,
    vnd DECIMAL(28,2) DEFAULT 0.00,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_user_id (user_id),
    INDEX idx_username (username),
    INDEX idx_balance (balance),
    INDEX idx_is_active (is_active)
);

-- Create game_history table
CREATE TABLE IF NOT EXISTS game_history (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id VARCHAR(50) NOT NULL,
    game_type VARCHAR(50) NOT NULL,
    bet_amount DECIMAL(28,2) NOT NULL,
    win_amount DECIMAL(28,2) DEFAULT 0.00,
    result VARCHAR(20) NOT NULL,
    game_data JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_user_id (user_id),
    INDEX idx_game_type (game_type),
    INDEX idx_created_at (created_at),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- Create daily_rewards table
CREATE TABLE IF NOT EXISTS daily_rewards (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id VARCHAR(50) NOT NULL,
    reward_date DATE NOT NULL,
    reward_amount DECIMAL(28,2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_user_date (user_id, reward_date),
    INDEX idx_user_id (user_id),
    INDEX idx_reward_date (reward_date),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- Create transactions table
CREATE TABLE IF NOT EXISTS transactions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id VARCHAR(50) NOT NULL,
    transaction_type ENUM('deposit', 'withdraw', 'game_win', 'game_loss', 'daily_reward', 'admin_adjust') NOT NULL,
    amount DECIMAL(28,2) NOT NULL,
    balance_before DECIMAL(28,2) NOT NULL,
    balance_after DECIMAL(28,2) NOT NULL,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_user_id (user_id),
    INDEX idx_transaction_type (transaction_type),
    INDEX idx_created_at (created_at),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
);

-- Create group_settings table
CREATE TABLE IF NOT EXISTS group_settings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    group_id VARCHAR(50) UNIQUE NOT NULL,
    settings JSON NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_group_id (group_id)
);

-- Create admin_list table
CREATE TABLE IF NOT EXISTS admin_list (
    id INT AUTO_INCREMENT PRIMARY KEY,
    group_id VARCHAR(50) NOT NULL,
    user_id VARCHAR(50) NOT NULL,
    admin_type ENUM('super_admin', 'regular_admin') NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY unique_group_user (group_id, user_id),
    INDEX idx_group_id (group_id),
    INDEX idx_user_id (user_id),
    INDEX idx_admin_type (admin_type)
);

-- Create mute_list table
CREATE TABLE IF NOT EXISTS mute_list (
    id INT AUTO_INCREMENT PRIMARY KEY,
    group_id VARCHAR(50) NOT NULL,
    user_id VARCHAR(50) NOT NULL,
    muted_by VARCHAR(50) NOT NULL,
    reason TEXT,
    muted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NULL,
    is_active BOOLEAN DEFAULT TRUE,
    UNIQUE KEY unique_group_user_active (group_id, user_id, is_active),
    INDEX idx_group_id (group_id),
    INDEX idx_user_id (user_id),
    INDEX idx_is_active (is_active),
    INDEX idx_expires_at (expires_at)
);

-- Create system_logs table
CREATE TABLE IF NOT EXISTS system_logs (
    id INT AUTO_INCREMENT PRIMARY KEY,
    log_level ENUM('DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL') NOT NULL,
    message TEXT NOT NULL,
    context JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_log_level (log_level),
    INDEX idx_created_at (created_at)
);

-- Insert default admin user (replace with actual admin user ID)
-- INSERT INTO users (user_id, username, balance, vnd, is_active) 
-- VALUES ('admin_user_id', 'Admin User', 1000000.00, 0.00, TRUE)
-- ON DUPLICATE KEY UPDATE username = VALUES(username);

-- Create indexes for better performance
CREATE INDEX idx_users_balance_desc ON users(balance DESC);
CREATE INDEX idx_game_history_user_date ON game_history(user_id, created_at DESC);
CREATE INDEX idx_transactions_user_date ON transactions(user_id, created_at DESC);

-- Show completion message
SELECT 'Zalo Bot database initialization completed successfully!' as message;
