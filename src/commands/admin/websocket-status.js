import { getApi } from "../../index.js";

/**
 * Command để kiểm tra trạng thái auto restart WebSocket
 */
export async function checkWebSocketStatus(api, message) {
  try {
    const listener = api.listener;
    const status = listener.getAutoRestartStatus();
    
    if (!status) {
      await api.sendMessage({
        text: "❌ Không thể lấy thông tin trạng thái WebSocket"
      }, message.threadId);
      return;
    }

    const timeSinceLastSuccess = Math.floor(status.timeSinceLastSuccess / 1000);
    const statusText = status.isRestarting ? "🔄 Đang restart" : "✅ Hoạt động bình thường";
    
    const statusMessage = `🔌 **Trạng Thái WebSocket**

${statusText}

📊 **Thông tin chi tiết:**
• Số lần retry: ${status.retryCount}/${status.maxRetries}
• Thời gian từ lần kết nối thành công cuối: ${timeSinceLastSuccess}s
• Đang restart: ${status.isRestarting ? "Có" : "Không"}

🕒 **Cấu hình:**
• Delay giữa các lần retry: 5-60 giây
• Health check interval: 30 giây
• Max retry attempts: ${status.maxRetries}`;

    await api.sendMessage({
      text: statusMessage
    }, message.threadId);

  } catch (error) {
    console.error("Lỗi khi kiểm tra trạng thái WebSocket:", error);
    await api.sendMessage({
      text: "❌ Lỗi khi kiểm tra trạng thái WebSocket"
    }, message.threadId);
  }
}

/**
 * Command để restart WebSocket thủ công
 */
export async function restartWebSocket(api, message) {
  try {
    await api.sendMessage({
      text: "🔄 Đang restart WebSocket..."
    }, message.threadId);

    const listener = api.listener;
    listener.reconnect();

    setTimeout(async () => {
      const status = listener.getAutoRestartStatus();
      if (status && !status.isRestarting) {
        await api.sendMessage({
          text: "✅ WebSocket đã được restart thành công!"
        }, message.threadId);
      } else {
        await api.sendMessage({
          text: "⚠️ WebSocket đang trong quá trình restart..."
        }, message.threadId);
      }
    }, 3000);

  } catch (error) {
    console.error("Lỗi khi restart WebSocket:", error);
    await api.sendMessage({
      text: "❌ Lỗi khi restart WebSocket"
    }, message.threadId);
  }
}

