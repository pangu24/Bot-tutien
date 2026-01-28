import fs from "fs/promises";
import path from "path";
import schedule from "node-schedule";
import chalk from "chalk";
import Big from "big.js";
import { initializeGameBauCua } from "./bau-cua/bau-cua.js";
import { initializeGameChanLe } from "./chan-le/chan-le.js";
import { initializeGameTaiXiu } from "./tai-xiu/tai-xiu.js";
import { initializeGameVietlott655 } from "./vietlott/vietlott655.js";

const DATA_FILE_PATH = path.join(process.cwd(), "assets", "json-data", "data-game.json");

// Biến quản lý data game toàn cục
export const gameState = {
  data: {
    taixiu: {
      players: {},
      activeThreads: [],
      history: [],
      jackpot: new Big("1000000")
    },
    chanle: {
      jackpot: new Big("1000000"),
      history: []
    },
    baucua: {
      jackpot: new Big("1000000"), 
      history: []
    },
    vietlott655: {
      players: {},
      activeThreads: [],
      jackpot: new Big("1000000"),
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

// Hàm đọc data từ file
async function loadGameData() {
  try {
    const data = JSON.parse(await fs.readFile(DATA_FILE_PATH, "utf8"));
    
    // Chuyển đổi jackpot từ string sang Big.js
    if (data.taixiu && data.taixiu.jackpot) {
      data.taixiu.jackpot = new Big(data.taixiu.jackpot.toString());
    }
    if (data.chanle && data.chanle.jackpot) {
      data.chanle.jackpot = new Big(data.chanle.jackpot.toString());
    }
    if (data.baucua && data.baucua.jackpot) {
      data.baucua.jackpot = new Big(data.baucua.jackpot.toString());
    }
    if (data.vietlott655 && data.vietlott655.jackpot) {
      data.vietlott655.jackpot = new Big(data.vietlott655.jackpot.toString());
    }
    
    gameState.data = data;
    console.log(chalk.magentaBright("Đã nạp dữ liệu game từ file thành công"));
  } catch (error) {
    console.error("Lỗi khi đọc file data game:", error);
  }
}

// Hàm lưu data vào file
async function saveGameData() {
  try {
    // Tạo bản sao để chuyển đổi Big.js thành string
    const dataToSave = JSON.parse(JSON.stringify(gameState.data));
    
    // Chuyển đổi Big.js thành string cho JSON
    if (dataToSave.taixiu && dataToSave.taixiu.jackpot && typeof dataToSave.taixiu.jackpot === 'object') {
      dataToSave.taixiu.jackpot = gameState.data.taixiu.jackpot.toString();
    }
    if (dataToSave.chanle && dataToSave.chanle.jackpot && typeof dataToSave.chanle.jackpot === 'object') {
      dataToSave.chanle.jackpot = gameState.data.chanle.jackpot.toString();
    }
    if (dataToSave.baucua && dataToSave.baucua.jackpot && typeof dataToSave.baucua.jackpot === 'object') {
      dataToSave.baucua.jackpot = gameState.data.baucua.jackpot.toString();
    }
    if (dataToSave.vietlott655 && dataToSave.vietlott655.jackpot && typeof dataToSave.vietlott655.jackpot === 'object') {
      dataToSave.vietlott655.jackpot = gameState.data.vietlott655.jackpot.toString();
    }
    
    await fs.writeFile(DATA_FILE_PATH, JSON.stringify(dataToSave, null, 2));
  } catch (error) {
    console.error("Lỗi khi ghi file data game:", error);
  }
}

// Hàm kiểm tra và lưu thay đổi
async function checkAndSaveChanges() {
  const hasChanges = Object.values(gameState.changes).some(change => change);
  
  if (hasChanges) {
    await saveGameData();
    // Reset tất cả changes về false
    Object.keys(gameState.changes).forEach(key => {
      gameState.changes[key] = false;
    });
  }
}

// Khởi tạo service
export async function initializeGameDataManager(api) {
  await loadGameData();
  await Promise.all([
    initializeGameBauCua(),
    initializeGameChanLe(),
    initializeGameTaiXiu(api),
    initializeGameVietlott655(api),
  ]);
  
  schedule.scheduleJob("*/5 * * * * *", async () => {
    await checkAndSaveChanges();
  });
  
  console.log(chalk.magentaBright("Khởi động service quản lý data game hoàn tất"));
}