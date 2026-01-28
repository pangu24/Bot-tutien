import { connection, NAME_TABLE_PLAYERS, NAME_TABLE_ACCOUNT, nameServer } from "./index.js";
import Big from "big.js";

// =====================================================
// PLAYER DATABASE FUNCTIONS - DECIMAL VERSION
// Hỗ trợ số không giới hạn với DECIMAL(20,2)
// =====================================================

/**
 * Cập nhật số dư người chơi với DECIMAL
 * @param {string} idUser - ID người dùng Zalo
 * @param {string|number|Big} amount - Số tiền (hỗ trợ string cho số lớn)
 * @param {boolean|null} isWin - Có thắng không
 * @param {string|number|Big} numAmountWin - Số tiền thắng riêng
 * @returns {Promise<Object>} Kết quả cập nhật
 */
export async function updatePlayerBalance(idUser, amount, isWin = null, numAmountWin) {
  try {
    const [playerRows] = await connection.execute(
      `SELECT balance FROM ${NAME_TABLE_PLAYERS} WHERE idUserZalo = ?`, 
      [idUser]
    );

    if (playerRows.length === 0) {
      return { 
        success: false, 
        message: `${nameServer}: Không tìm thấy người chơi. ❌` 
      };
    }

    // Sử dụng Big.js để xử lý số lớn
    const oldBalance = new Big(playerRows[0].balance);
    const bigNumAmount = new Big(amount);
    const newBalance = oldBalance.plus(bigNumAmount);
    const numBalanceWin = numAmountWin ? new Big(numAmountWin) : new Big(0);
    const isSetWinPoint = numBalanceWin.gt(0) ? 1 : 0;

    let query = `UPDATE ${NAME_TABLE_PLAYERS} SET balance = ?`;
    let params = [newBalance.toFixed(2)]; // Lưu với 2 chữ số thập phân

    if (isWin !== null) {
      query += `, 
        totalWinnings = CASE WHEN ? > 0 THEN totalWinnings + ? ELSE totalWinnings END,
        totalLosses = CASE WHEN ? < 0 THEN totalLosses - ? ELSE totalLosses END,
        totalGames = totalGames + 1,
        totalWinGames = totalWinGames + ?`;

      const positiveAmount = isSetWinPoint && numAmountWin 
        ? numBalanceWin.toFixed(2) 
        : bigNumAmount.gt(0) ? bigNumAmount.toFixed(2) : "0.00";
      
      const negativeAmount = !isSetWinPoint && numAmountWin 
        ? numBalanceWin.abs().toFixed(2) 
        : bigNumAmount.lt(0) ? bigNumAmount.abs().toFixed(2) : "0.00";

      params.push(
        bigNumAmount.toFixed(2), 
        positiveAmount, 
        bigNumAmount.toFixed(2), 
        negativeAmount, 
        isWin ? 1 : 0
      );
    }

    query += ` WHERE idUserZalo = ?`;
    params.push(idUser);

    const [result] = await connection.execute(query, params);

    if (result.affectedRows === 1) {
      if (isWin !== null) {
        // Cập nhật netProfit
        const netProfitQuery = `
          UPDATE ${NAME_TABLE_PLAYERS} 
          SET netProfit = totalWinnings - totalLosses 
          WHERE idUserZalo = ?
        `;
        await connection.execute(netProfitQuery, [idUser]);

        // Cập nhật winRate
        const winRateQuery = `
          UPDATE ${NAME_TABLE_PLAYERS} 
          SET winRate = CASE 
            WHEN totalGames > 0 THEN (totalWinGames / totalGames) * 100 
            ELSE 0 
          END 
          WHERE idUserZalo = ?
        `;
        await connection.execute(winRateQuery, [idUser]);
      }

      return { 
        success: true, 
        message: `${nameServer}: Cập nhật số dư thành công. ✅`,
        newBalance: newBalance.toFixed(2)
      };
    } else {
      return { 
        success: false, 
        message: `${nameServer}: Cập nhật thất bại. ❌` 
      };
    }
  } catch (error) {
    console.error("Lỗi khi cập nhật số dư người chơi:", error);
    return { 
      success: false, 
      message: `${nameServer}: Đã xảy ra lỗi khi cập nhật số dư. ❌` 
    };
  }
}

/**
 * Lấy số dư người chơi
 * @param {string} idUser - ID người dùng Zalo
 * @returns {Promise<Object>} Số dư người chơi
 */
export async function getPlayerBalance(idUser) {
  try {
    const [rows] = await connection.execute(
      `SELECT balance FROM ${NAME_TABLE_PLAYERS} WHERE idUserZalo = ?`, 
      [idUser]
    );

    if (rows.length > 0) {
      const balance = new Big(rows[0].balance);
      return { 
        success: true, 
        balance: balance.toString() 
      };
    } else {
      return {
        success: false,
        message: `Không tìm thấy dữ liệu người chơi của bạn, nếu chưa đăng nhập, hãy chat lệnh game để xem hướng dẫn!`,
      };
    }
  } catch (error) {
    console.error("Lỗi khi lấy số dư người chơi:", error);
    return { 
      success: false, 
      message: `Đã xảy ra lỗi khi lấy số dư!` 
    };
  }
}

/**
 * Cập nhật số dư VND tài khoản
 * @param {string} username - Tên đăng nhập
 * @param {string|number|Big} amount - Số tiền
 * @returns {Promise<Object>} Kết quả cập nhật
 */
export async function updateAccountVND(username, amount) {
  try {
    const [currentBalance] = await connection.execute(
      `SELECT vnd FROM ${NAME_TABLE_ACCOUNT} WHERE username = ?`, 
      [username]
    );

    if (currentBalance.length === 0) {
      return { 
        success: false, 
        message: `${nameServer}: Không tìm thấy tài khoản!` 
      };
    }

    const currentVND = new Big(currentBalance[0].vnd);
    const bigIntAmount = new Big(amount);
    const newBalance = currentVND.plus(bigIntAmount);

    const [result] = await connection.execute(
      `UPDATE ${NAME_TABLE_ACCOUNT} SET vnd = ? WHERE username = ?`, 
      [newBalance.toFixed(2), username]
    );

    if (result.affectedRows === 1) {
      return { 
        success: true, 
        message: `${nameServer}: Cập nhật số dư VND thành công. ✅` 
      };
    } else {
      return { 
        success: false, 
        message: `${nameServer}: Cập nhật thất bại. ❌` 
      };
    }
  } catch (error) {
    console.error("Lỗi khi cập nhật số dư VND của tài khoản:", error);
    return { 
      success: false, 
      message: `${nameServer}: Đã xảy ra lỗi khi cập nhật số dư VND!` 
    };
  }
}

/**
 * Lấy thông tin người chơi với số dư lớn
 * @param {string} idUserZalo - ID Zalo
 * @returns {Promise<Object>} Thông tin người chơi
 */
export async function getPlayerInfo(idUserZalo) {
  try {
    const [rows] = await connection.execute(
      `SELECT * FROM ${NAME_TABLE_PLAYERS} WHERE idUserZalo = ?`, 
      [idUserZalo]
    );

    if (rows.length > 0) {
      const player = rows[0];
      return {
        success: true,
        data: {
          id: player.id,
          username: player.username,
          idUserZalo: player.idUserZalo,
          playerName: player.playerName,
          balance: new Big(player.balance).toString(),
          totalWinnings: new Big(player.totalWinnings).toString(),
          totalLosses: new Big(player.totalLosses).toString(),
          netProfit: new Big(player.netProfit).toString(),
          totalWinGames: player.totalWinGames,
          totalGames: player.totalGames,
          winRate: player.winRate,
          lastDailyReward: player.lastDailyReward,
          isBanned: player.isBanned
        }
      };
    } else {
      return {
        success: false,
        message: "Không tìm thấy thông tin người chơi"
      };
    }
  } catch (error) {
    console.error("Lỗi khi lấy thông tin người chơi:", error);
    return {
      success: false,
      message: "Đã xảy ra lỗi khi lấy thông tin người chơi"
    };
  }
}

/**
 * Tạo người chơi mới với số dư lớn
 * @param {string} idUserZalo - ID Zalo
 * @param {string} playerName - Tên người chơi
 * @param {string|number|Big} initialBalance - Số dư ban đầu
 * @returns {Promise<Object>} Kết quả tạo
 */
export async function createPlayer(idUserZalo, playerName, initialBalance = "10000") {
  try {
    const balance = new Big(initialBalance).toFixed(2);
    const username = `player_${idUserZalo}_${Date.now()}`;

    const [result] = await connection.execute(
      `INSERT INTO ${NAME_TABLE_PLAYERS} 
       (username, idUserZalo, playerName, balance, registrationTime) 
       VALUES (?, ?, ?, ?, NOW())`,
      [username, idUserZalo, playerName, balance]
    );

    if (result.affectedRows === 1) {
      return {
        success: true,
        message: `${nameServer}: Tạo tài khoản game thành công! ✅`,
        playerId: result.insertId,
        username: username
      };
    } else {
      return {
        success: false,
        message: `${nameServer}: Tạo tài khoản thất bại! ❌`
      };
    }
  } catch (error) {
    console.error("Lỗi khi tạo người chơi:", error);
    return {
      success: false,
      message: `${nameServer}: Đã xảy ra lỗi khi tạo tài khoản!`
    };
  }
}

/**
 * Lấy top người chơi với số dư lớn
 * @param {number} limit - Số lượng người chơi
 * @returns {Promise<Array>} Danh sách top người chơi
 */
export async function getTopPlayersByBalance(limit = 10) {
  try {
    const [rows] = await connection.execute(
      `SELECT username, playerName, balance, totalWinnings, totalLosses, netProfit, winRate
       FROM ${NAME_TABLE_PLAYERS} 
       WHERE isBanned = FALSE 
       ORDER BY CAST(balance AS DECIMAL(20,2)) DESC 
       LIMIT ?`,
      [limit]
    );

    return rows.map(player => ({
      username: player.username,
      playerName: player.playerName,
      balance: new Big(player.balance).toString(),
      totalWinnings: new Big(player.totalWinnings).toString(),
      totalLosses: new Big(player.totalLosses).toString(),
      netProfit: new Big(player.netProfit).toString(),
      winRate: player.winRate
    }));
  } catch (error) {
    console.error("Lỗi khi lấy top người chơi:", error);
    return [];
  }
}


