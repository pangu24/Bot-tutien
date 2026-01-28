import { connection, NAME_TABLE_PLAYERS } from './index.js';
import Big from 'big.js';

export async function getTopPlayers() {
  try {
    console.log('🔍 Đang lấy danh sách top người chơi...');
    
    // Lấy tất cả người chơi với điều kiện lọc đơn giản hơn
    const [rows] = await connection.execute(
      `SELECT idUserZalo, playerName, balance 
       FROM ${NAME_TABLE_PLAYERS} 
       WHERE isBanned = FALSE 
       ORDER BY CAST(balance AS DECIMAL(65,2)) DESC 
       LIMIT 20`
    );

    console.log(`📊 Tìm thấy ${rows.length} người chơi`);
    
    // Log chi tiết để debug
    if (rows.length > 0) {
      console.log('📋 Chi tiết người chơi:');
      rows.slice(0, 5).forEach((player, i) => {
        console.log(`   ${i+1}. ${player.playerName}: ${player.balance} (${typeof player.balance})`);
      });
    }

    // Chuyển đổi balance sang Big và sắp xếp lại
    const sortedPlayers = rows
      .map(player => {
        try {
          const balanceValue = player.balance || '0';
          console.log(`🔍 Parse balance cho ${player.playerName}: "${balanceValue}" -> Big(${balanceValue})`);
          
          return {
            idUser: player.idUserZalo,
            playerName: player.playerName,
            balance: new Big(balanceValue)
          };
        } catch (error) {
          console.log(`⚠️  Lỗi parse balance cho ${player.playerName}: ${player.balance} - ${error.message}`);
          return {
            idUser: player.idUserZalo,
            playerName: player.playerName,
            balance: new Big('0')
          };
        }
      })
      .sort((a, b) => b.balance.minus(a.balance))
      .slice(0, 20) // Lấy top 20
      .map((player, index) => ({
        rank: index + 1,
        idUser: player.idUser,
        playerName: player.playerName,
        balance: player.balance.toString()
      }));

    console.log(`✅ Trả về ${sortedPlayers.length} người chơi top`);
    return sortedPlayers;
  } catch (error) {
    console.error('❌ Lỗi khi lấy danh sách top người chơi:', error.message);
    return [];
  }
}
