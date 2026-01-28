import fs from "fs/promises";
import path from "path";
import chalk from "chalk";
import schedule from "node-schedule";
import Big from "big.js";

// =====================================================
// GAME MANAGER UNLIMITED - Hỗ trợ số không giới hạn
// =====================================================

const DATA_FILE_PATH = path.join(process.cwd(), "assets", "json-data", "data-game-unlimited.json");

// Biến quản lý data game với số không giới hạn
export const gameStateUnlimited = {
  data: {
    taixiu: {
      players: {},
      activeThreads: [],
      history: [],
      jackpot: "1000000000000000000" // 1 tỷ tỷ (1e18)
    },
    chanle: {
      jackpot: "1000000000000000000",
      history: []
    },
    baucua: {
      jackpot: "1000000000000000000", 
      history: []
    },
    vietlott655: {
      players: {},
      activeThreads: [],
      jackpot: "1000000000000000000",
      history: []
    }
  },
  changes: {
    taixiu: false,
    chanle: false, 
    baucua: false,
    vietlott655: false
  }
};

/**
 * Hàm đọc data từ file với hỗ trợ số lớn
 */
async function loadGameDataUnlimited() {
  try {
    const data = JSON.parse(await fs.readFile(DATA_FILE_PATH, "utf8"));
    
    // Convert tất cả số thành string để tránh mất độ chính xác
    if (data.taixiu) {
      gameStateUnlimited.data.taixiu = {
        ...data.taixiu,
        jackpot: data.taixiu.jackpot ? String(data.taixiu.jackpot) : "1000000000000000000"
      };
    }
    
    if (data.chanle) {
      gameStateUnlimited.data.chanle = {
        ...data.chanle,
        jackpot: data.chanle.jackpot ? String(data.chanle.jackpot) : "1000000000000000000"
      };
    }
    
    if (data.baucua) {
      gameStateUnlimited.data.baucua = {
        ...data.baucua,
        jackpot: data.baucua.jackpot ? String(data.baucua.jackpot) : "1000000000000000000"
      };
    }
    
    if (data.vietlott655) {
      gameStateUnlimited.data.vietlott655 = {
        ...data.vietlott655,
        jackpot: data.vietlott655.jackpot ? String(data.vietlott655.jackpot) : "1000000000000000000"
      };
    }
    
    console.log(chalk.magentaBright("✓ Đã nạp dữ liệu game unlimited từ file thành công"));
  } catch (error) {
    console.error("Lỗi khi đọc file data game unlimited:", error);
    // Tạo file mới nếu không tồn tại
    await saveGameDataUnlimited();
  }
}

/**
 * Hàm lưu data vào file với hỗ trợ số lớn
 */
async function saveGameDataUnlimited() {
  try {
    // Đảm bảo tất cả số được lưu dưới dạng string
    const dataToSave = {
      taixiu: {
        ...gameStateUnlimited.data.taixiu,
        jackpot: String(gameStateUnlimited.data.taixiu.jackpot)
      },
      chanle: {
        ...gameStateUnlimited.data.chanle,
        jackpot: String(gameStateUnlimited.data.chanle.jackpot)
      },
      baucua: {
        ...gameStateUnlimited.data.baucua,
        jackpot: String(gameStateUnlimited.data.baucua.jackpot)
      },
      vietlott655: {
        ...gameStateUnlimited.data.vietlott655,
        jackpot: String(gameStateUnlimited.data.vietlott655.jackpot)
      }
    };
    
    await fs.writeFile(DATA_FILE_PATH, JSON.stringify(dataToSave, null, 2));
    console.log(chalk.green("✓ Đã lưu dữ liệu game unlimited"));
  } catch (error) {
    console.error("Lỗi khi ghi file data game unlimited:", error);
  }
}

/**
 * Hàm kiểm tra và lưu thay đổi
 */
async function checkAndSaveChangesUnlimited() {
  const hasChanges = Object.values(gameStateUnlimited.changes).some(change => change);
  
  if (hasChanges) {
    await saveGameDataUnlimited();
    // Reset tất cả changes về false
    Object.keys(gameStateUnlimited.changes).forEach(key => {
      gameStateUnlimited.changes[key] = false;
    });
  }
}

/**
 * Hàm cập nhật jackpot với số không giới hạn
 * @param {string} gameType - Loại game
 * @param {string|Big} amount - Số tiền
 * @param {boolean} isAdd - true = cộng, false = trừ
 */
export function updateJackpotUnlimited(gameType, amount, isAdd = true) {
  if (!gameStateUnlimited.data[gameType]) {
    console.error(`Game type ${gameType} không tồn tại`);
    return;
  }
  
  const currentJackpot = new Big(gameStateUnlimited.data[gameType].jackpot);
  const amountBig = new Big(amount);
  
  if (isAdd) {
    gameStateUnlimited.data[gameType].jackpot = currentJackpot.plus(amountBig).toString();
  } else {
    const newJackpot = currentJackpot.minus(amountBig);
    // Đảm bảo jackpot không âm
    gameStateUnlimited.data[gameType].jackpot = newJackpot.gt(0)
      ? newJackpot.toString()
      : "1000000000000000000"; // Reset về 1 tỷ tỷ nếu âm
  }
  
  gameStateUnlimited.changes[gameType] = true;
}

/**
 * Hàm lấy jackpot hiện tại
 * @param {string} gameType - Loại game
 * @returns {Big} Jackpot hiện tại
 */
export function getJackpotUnlimited(gameType) {
  if (!gameStateUnlimited.data[gameType]) {
    return new Big(0);
  }
  
  return new Big(gameStateUnlimited.data[gameType].jackpot);
}

/**
 * Hàm format số tiền lớn
 * @param {string|Big} amount - Số tiền
 * @returns {string} Số tiền đã format
 */
export function formatCurrencyUnlimited(amount) {
  const bigAmount = new Big(amount);

  // Nếu số quá lớn, sử dụng ký hiệu khoa học
  if (bigAmount.gte(1e15)) {
    return `${bigAmount.toExponential(2)} VNĐ`;
  }

  const isNegative = bigAmount.lt(0);
  const absoluteAmount = isNegative ? bigAmount.abs() : bigAmount;
  const rawString = (() => {
    const str = absoluteAmount.toString();
    if (!/e/i.test(str)) return str;

    const [mantissa, exponentStr] = str.toLowerCase().split("e");
    const exponent = Number(exponentStr);
    const normalizedMantissa = mantissa.replace(/^[+-]/, "");
    const decimalIndex = normalizedMantissa.includes(".")
      ? normalizedMantissa.indexOf(".")
      : normalizedMantissa.length;
    const digits = normalizedMantissa.replace(".", "");
    const newDecimalIndex = decimalIndex + exponent;

    if (newDecimalIndex <= 0) {
      return `0.${"0".repeat(-newDecimalIndex)}${digits}`;
    }

    if (newDecimalIndex >= digits.length) {
      return `${digits}${"0".repeat(newDecimalIndex - digits.length)}`;
    }

    return `${digits.slice(0, newDecimalIndex)}.${digits.slice(newDecimalIndex)}`;
  })();
  const [integerPartRaw, decimalPart] = rawString.split(".");
  const safeIntegerPart = integerPartRaw === "" ? "0" : integerPartRaw;
  const integerPartClean = safeIntegerPart.replace(/^0+(\d)/, "$1");
  const integerPart = integerPartClean === "" ? "0" : integerPartClean;
  const formattedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const cleanedDecimal = decimalPart ? decimalPart.replace(/0+$/, "") : "";
  const decimalSegment = cleanedDecimal ? `,${cleanedDecimal}` : "";
  const sign = isNegative ? "-" : "";

  return `${sign}${formattedInteger}${decimalSegment} VNĐ`;
}

/**
 * Hàm kiểm tra số tiền có hợp lệ không
 * @param {string|number|Big} amount - Số tiền
 * @returns {boolean} Có hợp lệ không
 */
export function isValidAmount(amount) {
  try {
    const bigAmount = new Big(amount);
    return bigAmount.gte(0) && bigAmount.lte(1e30); // Giới hạn 1e30
  } catch (error) {
    return false;
  }
}

/**
 * Hàm so sánh số tiền
 * @param {string|Big} amount1 - Số tiền 1
 * @param {string|Big} amount2 - Số tiền 2
 * @returns {number} -1, 0, 1
 */
export function compareAmounts(amount1, amount2) {
  const big1 = new Big(amount1);
  const big2 = new Big(amount2);
  
  if (big1.lt(big2)) return -1;
  if (big1.gt(big2)) return 1;
  return 0;
}

/**
 * Hàm tính phần trăm
 * @param {string|Big} amount - Số tiền
 * @param {string|Big} percentage - Phần trăm (0-100)
 * @returns {Big} Kết quả
 */
export function calculatePercentage(amount, percentage) {
  const bigAmount = new Big(amount);
  const bigPercentage = new Big(percentage);
  
  return bigAmount.mul(bigPercentage).div(100);
}

/**
 * Khởi tạo service unlimited
 */
export async function initializeGameDataManagerUnlimited(api) {
  await loadGameDataUnlimited();
  
  // Lên lịch auto-save mỗi 5 giây
  schedule.scheduleJob("*/5 * * * * *", async () => {
    await checkAndSaveChangesUnlimited();
  });
  
  console.log(chalk.magentaBright("✓ Khởi động service quản lý data game unlimited hoàn tất"));
}

/**
 * Hàm backup dữ liệu game
 * @param {string} backupPath - Đường dẫn backup
 */
export async function backupGameDataUnlimited(backupPath) {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(backupPath, `game-data-backup-${timestamp}.json`);
    
    await fs.mkdir(backupPath, { recursive: true });
    await fs.writeFile(backupFile, JSON.stringify(gameStateUnlimited.data, null, 2));
    
    console.log(chalk.green(`✓ Đã backup dữ liệu game tại: ${backupFile}`));
    return backupFile;
  } catch (error) {
    console.error("Lỗi khi backup dữ liệu game:", error);
    return null;
  }
}

/**
 * Hàm restore dữ liệu game từ backup
 * @param {string} backupFile - File backup
 */
export async function restoreGameDataUnlimited(backupFile) {
  try {
    const data = JSON.parse(await fs.readFile(backupFile, "utf8"));
    
    // Validate dữ liệu
    const requiredGames = ['taixiu', 'chanle', 'baucua', 'vietlott655'];
    for (const game of requiredGames) {
      if (!data[game] || !data[game].jackpot) {
        throw new Error(`Dữ liệu game ${game} không hợp lệ`);
      }
    }
    
    // Restore dữ liệu
    gameStateUnlimited.data = data;
    
    // Lưu lại
    await saveGameDataUnlimited();
    
    console.log(chalk.green(`✓ Đã restore dữ liệu game từ: ${backupFile}`));
    return true;
  } catch (error) {
    console.error("Lỗi khi restore dữ liệu game:", error);
    return false;
  }
}


