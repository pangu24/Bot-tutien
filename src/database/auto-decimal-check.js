import mysql from 'mysql2/promise';
import Big from "big.js";
import fs from "fs/promises";
import path from "path";
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// =====================================================
// AUTO DECIMAL CHECK & UPGRADE SYSTEM
// Tự động kiểm tra và nâng cấp database khi khởi động
// =====================================================

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'bot-zalo-dqt',
  port: parseInt(process.env.DB_PORT) || 3306
};

const NAME_TABLE_PLAYERS = process.env.DB_TABLE_PLAYERS || "players_zalo";
const NAME_TABLE_ACCOUNT = process.env.DB_TABLE_ACCOUNT || "account";

/**
 * Kiểm tra xem database có cần nâng cấp sang DECIMAL không
 */
export async function checkDatabaseDecimalSupport() {
  console.log("🔍 Đang kiểm tra hỗ trợ DECIMAL của database...");
  
  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);
    
    // Kiểm tra cấu trúc bảng players_zalo
    const [playerColumns] = await connection.execute(`DESCRIBE ${NAME_TABLE_PLAYERS}`);
    const balanceColumn = playerColumns.find(col => col.Field === 'balance');
    
    // Kiểm tra cấu trúc bảng account
    const [accountColumns] = await connection.execute(`DESCRIBE ${NAME_TABLE_ACCOUNT}`);
    const vndColumn = accountColumns.find(col => col.Field === 'vnd');
    
    console.log(`📊 Current types:`);
    console.log(`   ${NAME_TABLE_PLAYERS}.balance: ${balanceColumn?.Type}`);
    console.log(`   ${NAME_TABLE_ACCOUNT}.vnd: ${vndColumn?.Type}`);
    
    // Kiểm tra chính xác DECIMAL(65,2)
    const balanceType = balanceColumn?.Type.toLowerCase().trim();
    const vndType = vndColumn?.Type.toLowerCase().trim();
    
    console.log(`🔍 Chi tiết kiểm tra:`);
    console.log(`   Balance type: "${balanceType}"`);
    console.log(`   VND type: "${vndType}"`);
    
    const isDecimal65Supported = 
      balanceType === 'decimal(65,2)' && 
      vndType === 'decimal(65,2)';
    
    // Kiểm tra xem có phải DECIMAL bất kỳ không (có thể là DECIMAL(28,2) cũ)
    const isAnyDecimalSupported = 
      balanceType.includes('decimal') && 
      vndType.includes('decimal');
    
    if (isDecimal65Supported) {
      console.log("✅ Database đã hỗ trợ DECIMAL(65,2) - 65 chữ số");
      return { needsUpgrade: false, message: "Database đã được nâng cấp lên DECIMAL(65,2)" };
    } else if (isAnyDecimalSupported) {
      console.log("⚠️  Database có DECIMAL nhưng chưa đủ lớn, cần nâng cấp lên DECIMAL(65,2)");
      return { 
        needsUpgrade: true, 
        message: "Database cần nâng cấp từ DECIMAL hiện tại lên DECIMAL(65,2)",
        currentTypes: {
          balance: balanceColumn?.Type,
          vnd: vndColumn?.Type
        }
      };
    } else {
      console.log("⚠️  Database chưa hỗ trợ DECIMAL, cần nâng cấp");
      return { 
        needsUpgrade: true, 
        message: "Database cần nâng cấp sang DECIMAL(65,2)",
        currentTypes: {
          balance: balanceColumn?.Type,
          vnd: vndColumn?.Type
        }
      };
    }
    
  } catch (error) {
    console.error("❌ Lỗi khi kiểm tra database:", error.message);
    return { 
      needsUpgrade: false, 
      error: true, 
      message: `Lỗi kiểm tra: ${error.message}` 
    };
  } finally {
    if (connection) await connection.end();
  }
}

/**
 * Thực hiện nâng cấp database sang DECIMAL
 */
export async function upgradeDatabaseToDecimal() {
  console.log("🔄 Đang nâng cấp database sang DECIMAL(65,2)...");
  
  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);
    
    // Backup dữ liệu trước khi nâng cấp
    await backupDatabaseData(connection);
    
    // Nâng cấp các cột lên DECIMAL(65,2) - tối đa 63 chữ số
    const columnsToUpgrade = [
      { table: NAME_TABLE_PLAYERS, column: 'balance', type: 'DECIMAL(65,2)' },
      { table: NAME_TABLE_PLAYERS, column: 'totalWinnings', type: 'DECIMAL(65,2)' },
      { table: NAME_TABLE_PLAYERS, column: 'totalLosses', type: 'DECIMAL(65,2)' },
      { table: NAME_TABLE_PLAYERS, column: 'netProfit', type: 'DECIMAL(65,2)' },
      { table: NAME_TABLE_PLAYERS, column: 'totalWinGames', type: 'DECIMAL(65,2)' },
      { table: NAME_TABLE_PLAYERS, column: 'totalGames', type: 'DECIMAL(65,2)' },
      { table: NAME_TABLE_ACCOUNT, column: 'vnd', type: 'DECIMAL(65,2)' }
    ];
    
    console.log("📊 Before migration:");
    for (const { table, column } of columnsToUpgrade) {
      try {
        const [columns] = await connection.execute(`DESCRIBE ${table}`);
        const col = columns.find(c => c.Field === column);
        console.log(`   ${table}.${column}: ${col?.Type}`);
      } catch (error) {
        console.log(`   ${table}.${column}: [ERROR] ${error.message}`);
      }
    }
    
    console.log("\n🔄 Migrating columns...");
    let successCount = 0;
    let errorCount = 0;
    
    for (const { table, column, type } of columnsToUpgrade) {
      try {
        await connection.execute(`ALTER TABLE ${table} MODIFY COLUMN ${column} ${type} DEFAULT 0`);
        console.log(`   ✅ ${table}.${column} → ${type}`);
        successCount++;
      } catch (error) {
        console.log(`   ❌ ${table}.${column}: ${error.message}`);
        errorCount++;
      }
    }
    
    console.log(`\n📊 Migration results: ${successCount} success, ${errorCount} errors`);
    
    console.log("\n📊 After migration:");
    for (const { table, column } of columnsToUpgrade) {
      try {
        const [columns] = await connection.execute(`DESCRIBE ${table}`);
        const col = columns.find(c => c.Field === column);
        console.log(`   ${table}.${column}: ${col?.Type}`);
      } catch (error) {
        console.log(`   ${table}.${column}: [ERROR] ${error.message}`);
      }
    }
    
    if (errorCount > 0) {
      console.log(`\n⚠️  Có ${errorCount} lỗi trong quá trình migration`);
      return { 
        success: false, 
        message: `Migration hoàn tất với ${errorCount} lỗi`,
        errors: errorCount,
        successCount: successCount
      };
    }
    
    console.log("\n✅ Nâng cấp database hoàn tất!");
    console.log("🎉 Database giờ hỗ trợ số tiền lên đến 65 chữ số!");
    return { success: true, message: "Nâng cấp thành công lên DECIMAL(65,2)" };
    
  } catch (error) {
    console.error("❌ Lỗi khi nâng cấp database:", error.message);
    return { success: false, message: `Lỗi nâng cấp: ${error.message}` };
  } finally {
    if (connection) await connection.end();
  }
}

/**
 * Backup dữ liệu database
 */
async function backupDatabaseData(connection) {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(process.cwd(), 'assets', 'json-data', `database-backup-${timestamp}.json`);
    
    // Backup players_zalo
    const [players] = await connection.execute(`SELECT * FROM ${NAME_TABLE_PLAYERS}`);
    
    // Backup account
    const [accounts] = await connection.execute(`SELECT * FROM ${NAME_TABLE_ACCOUNT}`);
    
    const backupData = {
      timestamp: new Date().toISOString(),
      players_zalo: players,
      account: accounts,
      backup_type: "auto_decimal_upgrade"
    };
    
    await fs.writeFile(backupPath, JSON.stringify(backupData, null, 2));
    console.log(`💾 Đã backup dữ liệu: ${backupPath}`);
    
  } catch (error) {
    console.error("⚠️  Lỗi khi backup dữ liệu:", error.message);
  }
}

/**
 * Kiểm tra và nâng cấp tự động với force refresh
 */
export async function autoCheckAndUpgrade() {
  console.log("🚀 BẮT ĐẦU KIỂM TRA TỰ ĐỘNG DATABASE");
  console.log("=" .repeat(40));
  
  const checkResult = await checkDatabaseDecimalSupport();
  
  if (checkResult.error) {
    console.log("❌ Không thể kiểm tra database:", checkResult.message);
    return { success: false, message: checkResult.message };
  }
  
  if (!checkResult.needsUpgrade) {
    console.log("✅ Database đã sẵn sàng, không cần nâng cấp");
    return { success: true, message: "Database đã được nâng cấp" };
  }
  
  console.log("🔄 Cần nâng cấp, đang thực hiện...");
  const upgradeResult = await upgradeDatabaseToDecimal();
  
  if (upgradeResult.success) {
    console.log("🎉 NÂNG CẤP TỰ ĐỘNG HOÀN TẤT!");
    console.log("✅ Database đã hỗ trợ DECIMAL(65,2)");
    console.log("✅ Hỗ trợ số tiền lên đến 63 chữ số");
    
    // Force refresh connection pool sau khi migration
    console.log("🔄 Đang refresh database connection...");
    await refreshDatabaseConnection();
  }
  
  return upgradeResult;
}

/**
 * Refresh database connection để clear cache
 */
async function refreshDatabaseConnection() {
  try {
    // Import connection từ index.js để refresh
    const { connection } = await import('./index.js');
    if (connection && typeof connection.end === 'function') {
      await connection.end();
      console.log("✅ Database connection đã được refresh");
    }
  } catch (error) {
    console.log("⚠️  Không thể refresh connection:", error.message);
  }
}

/**
 * Test với số lớn để đảm bảo hoạt động
 */
export async function testLargeNumberSupport() {
  console.log("🧪 Đang test hỗ trợ số lớn...");
  
  let connection;
  try {
    connection = await mysql.createConnection(dbConfig);
    
    // Test với số rất lớn (1 triệu tỷ tỷ tỷ tỷ)
    const testAmount = new Big("1000000000000000000000000000000000000000000000000000000000000");
    
    // Thử tạo bản ghi test
    const testUsername = `test_${Date.now()}`;
    await connection.execute(
      `INSERT INTO ${NAME_TABLE_PLAYERS} (username, idUserZalo, playerName, balance) VALUES (?, ?, ?, ?)`,
      [testUsername, 'test_id', 'Test User', testAmount.toFixed(2)]
    );
    
    // Đọc lại để kiểm tra
    const [result] = await connection.execute(
      `SELECT balance FROM ${NAME_TABLE_PLAYERS} WHERE username = ?`,
      [testUsername]
    );
    
    // Xóa bản ghi test
    await connection.execute(`DELETE FROM ${NAME_TABLE_PLAYERS} WHERE username = ?`, [testUsername]);
    
    if (result.length > 0) {
      const savedBalance = new Big(result[0].balance);
      if (savedBalance.eq(testAmount)) {
        console.log("✅ Test thành công! Database có thể xử lý số lớn");
        return true;
      } else {
        console.log("❌ Test thất bại! Số bị mất độ chính xác");
        return false;
      }
    }
    
  } catch (error) {
    console.error("❌ Lỗi khi test số lớn:", error.message);
    return false;
  } finally {
    if (connection) await connection.end();
  }
}
