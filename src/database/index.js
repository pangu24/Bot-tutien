import mysql from "mysql2/promise";
import chalk from "chalk";
import fs from "fs/promises";
import path from "path";
import { claimDailyReward, getMyCard, login, logout, isHaveLoginAccount, registerAccount, banPlayer, unbanPlayer, isPlayerBanned } from "./player.js";
import { getTopPlayers } from "./jdbc.js";
import { autoCheckAndUpgrade } from "./auto-decimal-check.js";

export * from "./player.js";
export * from "./jdbc.js";
export * from "./auto-decimal-check.js";
export { login, logout, isHaveLoginAccount, registerAccount, banPlayer, unbanPlayer, isPlayerBanned };

let nameServer = "";
let connection;
let NAME_TABLE_PLAYERS;
let NAME_TABLE_ACCOUNT;
let DAILY_REWARD;

async function loadConfig() {
  // Ưu tiên sử dụng environment variables từ .env
  const config = {
    host: process.env.DB_HOST || "localhost",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME || "bot-zalo-dqt",
    port: parseInt(process.env.DB_PORT) || 3306,
    nameServer: process.env.DB_NAME_SERVER || "BOT TU TIÊN V1",
    tablePlayerZalo: process.env.DB_TABLE_PLAYERS || "players_zalo",
    tableAccount: process.env.DB_TABLE_ACCOUNT || "account",
    dailyReward: parseInt(process.env.DB_DAILY_REWARD) || 100000000000,
    migrationStatus: process.env.DB_MIGRATION_STATUS || "rolled_back_to_bigint",
    rollbackDate: process.env.DB_ROLLBACK_DATE || new Date().toISOString(),
    rollbackBackup: {}
  };

  // Log cấu hình database đang sử dụng
  console.log(chalk.blue("📊 Database Configuration:"));
  console.log(chalk.blue(`   Host: ${config.host}`));
  console.log(chalk.blue(`   User: ${config.user}`));
  console.log(chalk.blue(`   Password: ${config.password ? '[SET]' : '[EMPTY]'}`));
  console.log(chalk.blue(`   Database: ${config.database}`));
  console.log(chalk.blue(`   Port: ${config.port}`));
  console.log(chalk.blue(`   Source: ${process.env.DB_HOST ? '.env file' : 'default values'}`));
  
  return config;
}

export async function initializeDatabase() {
  try {
    const config = await loadConfig();

    nameServer = config.nameServer;
    NAME_TABLE_PLAYERS = config.tablePlayerZalo;
    NAME_TABLE_ACCOUNT = config.tableAccount;
    DAILY_REWARD = config.dailyReward;

    // Tạo kết nối tạm thời Không cần chọn database
    const tempConnection = await mysql.createConnection({
      host: config.host,
      user: config.user,
      password: config.password,
    });

    // Tạo database nếu chưa tồn tại
    await tempConnection.execute(
      `CREATE DATABASE IF NOT EXISTS \`${config.database}\``
    );

    // Đóng kết nối tạm thời
    await tempConnection.end();

    // Tạo pool connection với database đã chọn
    connection = mysql.createPool({
      host: config.host,
      user: config.user,
      password: config.password,
      database: config.database,
      port: config.port,
    });

    const [tablesAccount] = await connection.execute(
      `SHOW TABLES LIKE '${NAME_TABLE_ACCOUNT}'`
    );
    if (tablesAccount.length === 0) {
      // Tạo bảng account nếu chưa tồn tại
      await connection.execute(`
            CREATE TABLE IF NOT EXISTS ${NAME_TABLE_ACCOUNT} (
                id INT PRIMARY KEY AUTO_INCREMENT,
                username VARCHAR(255) NOT NULL UNIQUE,
                password VARCHAR(255) NOT NULL,
                is_admin BOOLEAN DEFAULT false,
                vnd DECIMAL(65,2) DEFAULT 0
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            `);
      console.log(`✓ Đã kiểm tra/tạo bảng ${NAME_TABLE_ACCOUNT}`);
    }

    // Kiểm tra và tạo bảng players
    const [tables] = await connection.execute(
      `SHOW TABLES LIKE '${NAME_TABLE_PLAYERS}'`
    );

    if (tables.length === 0) {
      // Nếu bảng chưa tồn tại, tạo bảng mới
      await connection.execute(`
                CREATE TABLE ${NAME_TABLE_PLAYERS} (
                    id INT AUTO_INCREMENT,
                    username VARCHAR(255) NOT NULL,
                    idUserZalo VARCHAR(255) DEFAULT '-1',
                    playerName VARCHAR(255) NOT NULL,
                    balance BIGINT DEFAULT 10000,
                    registrationTime DATETIME,
                    totalWinnings BIGINT DEFAULT 0,
                    totalLosses BIGINT DEFAULT 0,
                    netProfit BIGINT DEFAULT 0,
                    totalWinGames BIGINT DEFAULT 0,
                    totalGames BIGINT DEFAULT 0,
                    winRate DECIMAL(5, 2) DEFAULT 0,
                    lastDailyReward DATETIME,
                    isBanned BOOLEAN DEFAULT FALSE,
                    PRIMARY KEY (id),
                    UNIQUE KEY (username)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            `);
      console.log(`✓ Đã tạo bảng ${NAME_TABLE_PLAYERS}`);
    } else {
      // Kiểm tra và thêm các cột còn thiếu
      const [columns] = await connection.execute(
        `SHOW COLUMNS FROM ${NAME_TABLE_PLAYERS}`
      );
      const existingColumns = columns.map((col) => col.Field);

      const requiredColumns = [
        {
          name: "username",
          query: "ADD COLUMN username VARCHAR(255) NOT NULL UNIQUE",
        },
        {
          name: "idUserZalo",
          query: "ADD COLUMN idUserZalo VARCHAR(255) DEFAULT '-1'",
        },
        {
          name: "playerName",
          query: "ADD COLUMN playerName VARCHAR(255) NOT NULL",
        },
        {
          name: "balance",
          query: "ADD COLUMN balance DECIMAL(65,2) DEFAULT 10000",
        },
        {
          name: "registrationTime",
          query: "ADD COLUMN registrationTime DATETIME",
        },
        {
          name: "totalWinnings",
          query: "ADD COLUMN totalWinnings DECIMAL(65,2) DEFAULT 0",
        },
        {
          name: "totalLosses",
          query: "ADD COLUMN totalLosses DECIMAL(65,2) DEFAULT 0",
        },
        {
          name: "netProfit",
          query: "ADD COLUMN netProfit DECIMAL(65,2) DEFAULT 0",
        },
        {
          name: "totalWinGames",
          query: "ADD COLUMN totalWinGames DECIMAL(65,2) DEFAULT 0",
        },
        {
          name: "totalGames",
          query: "ADD COLUMN totalGames DECIMAL(65,2) DEFAULT 0",
        },
        {
          name: "winRate",
          query: "ADD COLUMN winRate DECIMAL(5, 2) DEFAULT 0",
        },
        {
          name: "lastDailyReward",
          query: "ADD COLUMN lastDailyReward DATETIME",
        },
        {
          name: "isBanned",
          query: "ADD COLUMN isBanned BOOLEAN DEFAULT FALSE",
        },
      ];

      for (const column of requiredColumns) {
        if (!existingColumns.includes(column.name)) {
          await connection.execute(
            `ALTER TABLE ${NAME_TABLE_PLAYERS} ${column.query}`
          );
          console.log(
            `Đã thêm/sửa cột ${column.name} vào bảng ${NAME_TABLE_PLAYERS}`
          );
        }
      }
    }

    console.log(chalk.green("✓ Khởi tạo database thành công"));
    
    // Tự động kiểm tra và nâng cấp DECIMAL
    console.log(chalk.blue("🔍 Đang kiểm tra hỗ trợ DECIMAL..."));
    try {
      const upgradeResult = await autoCheckAndUpgrade();
      if (upgradeResult.success) {
        console.log(chalk.green("✅ Database đã sẵn sàng với DECIMAL support"));
      } else {
        console.log(chalk.yellow("⚠️  Có vấn đề với DECIMAL upgrade:", upgradeResult.message));
      }
    } catch (error) {
      console.log(chalk.yellow("⚠️  Lỗi khi kiểm tra DECIMAL:", error.message));
    }
    
  } catch (error) {
    console.error(chalk.red("Lỗi khi khởi tạo cơ sở dữ liệu: "), error);
    console.error(chalk.red("Vui lòng mở XAMPP MySQL và khởi động lại!"));
  }
}

export {
  connection,
  NAME_TABLE_PLAYERS,
  NAME_TABLE_ACCOUNT,
  claimDailyReward,
  getTopPlayers,
  nameServer,
  DAILY_REWARD,
};
