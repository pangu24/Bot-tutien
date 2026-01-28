import EventEmitter from "events";
import { logManagerBot } from "../utils/io-json.js";

export class AutoRestartManager extends EventEmitter {
  constructor(options = {}) {
    super();
    
    this.maxRetries = options.maxRetries || 5;
    this.retryDelay = options.retryDelay || 5000; // 5 giây
    this.maxRetryDelay = options.maxRetryDelay || 60000; // 1 phút
    this.backoffMultiplier = options.backoffMultiplier || 1.5;
    this.healthCheckInterval = options.healthCheckInterval || 120000; // 2 phút
    
    this.retryCount = 0;
    this.isRestarting = false;
    this.lastSuccessfulConnection = Date.now();
    this.healthCheckTimer = null;
    this.restartTimer = null;
    
    this.setupHealthCheck();
  }

  /**
   * Thiết lập health check định kỳ
   */
  setupHealthCheck() {
    this.healthCheckTimer = setInterval(() => {
      this.performHealthCheck();
    }, this.healthCheckInterval);
  }

  /**
   * Thực hiện health check
   */
  performHealthCheck() {
    // Chỉ log status, không tự động restart
    const timeSinceLastSuccess = Date.now() - this.lastSuccessfulConnection;
    console.log(`🔍 Health check: ${Math.round(timeSinceLastSuccess / 1000)}s since last activity`);
  }

  /**
   * Xử lý khi WebSocket kết nối thành công
   */
  onConnectionSuccess() {
    this.lastSuccessfulConnection = Date.now();
    this.retryCount = 0;
    this.isRestarting = false;
    
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    
    console.log("✅ WebSocket connection successful");
    this.emit("connected");
  }

  /**
   * Xử lý khi WebSocket gặp lỗi
   */
  onConnectionError(error) {
    console.error("❌ WebSocket connection error:", error.message);
    // Chỉ restart khi có lỗi thực sự
    this.handleConnectionIssue(`Connection error: ${error.message}`);
  }

  /**
   * Xử lý khi WebSocket đóng kết nối
   */
  onConnectionClosed() {
    console.log("🔌 WebSocket connection closed unexpectedly");
    // Chỉ restart khi đóng kết nối không mong muốn
    this.handleConnectionIssue("Connection closed unexpectedly");
  }

  /**
   * Xử lý vấn đề kết nối và thực hiện restart
   */
  handleConnectionIssue(reason) {
    if (this.isRestarting) {
      console.log("🔄 Already restarting, skipping...");
      return;
    }

    // Chỉ restart khi có lỗi thực sự, không phải do health check
    if (reason.includes("Health check")) {
      console.log("⏰ Health check detected issue, but not restarting automatically");
      return;
    }

    // Kiểm tra thời gian từ lần restart cuối cùng
    const timeSinceLastRestart = Date.now() - this.lastSuccessfulConnection;
    const minRestartInterval = 30000; // Tối thiểu 30 giây giữa các lần restart
    
    if (timeSinceLastRestart < minRestartInterval) {
      console.log("⏰ Too soon to restart, skipping...");
      return;
    }

    this.isRestarting = true;
    this.retryCount++;
    
    const logMessage = `🔄 WebSocket restart attempt ${this.retryCount}/${this.maxRetries} - Reason: ${reason}`;
    console.log(logMessage);
    logManagerBot(logMessage);

    if (this.retryCount > this.maxRetries) {
      console.error("❌ Max retry attempts reached. Stopping auto restart.");
      logManagerBot("❌ Max retry attempts reached. Stopping auto restart.");
      this.emit("maxRetriesReached");
      return;
    }

    // Tính toán delay với exponential backoff
    const delay = Math.min(
      this.retryDelay * Math.pow(this.backoffMultiplier, this.retryCount - 1),
      this.maxRetryDelay
    );

    console.log(`⏰ Restarting in ${delay / 1000} seconds...`);
    
    this.restartTimer = setTimeout(() => {
      this.performRestart();
    }, delay);
  }

  /**
   * Thực hiện restart WebSocket
   */
  performRestart() {
    console.log("🚀 Performing WebSocket restart...");
    this.emit("restart");
  }

  /**
   * Reset retry counter (khi restart thành công)
   */
  resetRetryCount() {
    this.retryCount = 0;
    this.isRestarting = false;
  }

  /**
   * Dừng auto restart
   */
  stop() {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = null;
    }
    
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    
    console.log("🛑 Auto restart manager stopped");
  }

  /**
   * Lấy thông tin trạng thái
   */
  getStatus() {
    return {
      retryCount: this.retryCount,
      maxRetries: this.maxRetries,
      isRestarting: this.isRestarting,
      lastSuccessfulConnection: this.lastSuccessfulConnection,
      timeSinceLastSuccess: Date.now() - this.lastSuccessfulConnection
    };
  }
}

/**
 * Tạo instance auto restart manager với cấu hình mặc định
 */
export function createAutoRestartManager(options = {}) {
  return new AutoRestartManager(options);
}

