import axios from "axios";
import { JSDOM } from "jsdom";
import { readGroupSettings, writeGroupSettings } from "../../../utils/io-json.js";
import { MessageType } from "../../../api-zalo/index.js";
import { sendMessageComplete, sendMessageWarning } from "../../chat-zalo/chat-style/chat-style.js";
import { getGlobalPrefix } from "../../service.js";
import { removeMention } from "../../../utils/format-util.js";
import { isAdmin } from "../../../index.js";
import fs from "fs";
import path from "path";

// Cache để lưu video ID đã thông báo
const videoNotificationCache = new Map();
const CACHE_FILE = path.join(process.cwd(), "assets", "data", "youtube-notification-cache.json");

// Load cache từ file khi khởi động
function loadVideoCache() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const cacheData = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
      for (const [key, timestamp] of Object.entries(cacheData)) {
        videoNotificationCache.set(key, timestamp);
      }
      console.log(`✅ Đã tải ${videoNotificationCache.size} video từ cache YouTube notification`);
    }
  } catch (error) {
    console.error("Lỗi khi tải cache YouTube notification:", error.message);
  }
}

// Lưu cache vào file
function saveVideoCache() {
  try {
    const cacheData = {};
    for (const [key, timestamp] of videoNotificationCache.entries()) {
      cacheData[key] = timestamp;
    }
    
    // Đảm bảo thư mục tồn tại
    const dir = path.dirname(CACHE_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cacheData, null, 2));
  } catch (error) {
    console.error("Lỗi khi lưu cache YouTube notification:", error.message);
  }
}

// Khởi tạo cache khi import module
loadVideoCache();

/**
 * Lấy thông tin kênh YouTube từ URL hoặc channel ID
 */
export async function getYouTubeChannelInfo(channelUrl) {
  try {
    let channelId = null;
    
    // Xử lý các định dạng URL khác nhau
    if (channelUrl.includes('youtube.com/channel/')) {
      channelId = channelUrl.split('youtube.com/channel/')[1].split('?')[0].split('/')[0];
    } else if (channelUrl.includes('youtube.com/c/')) {
      const channelName = channelUrl.split('youtube.com/c/')[1].split('?')[0].split('/')[0];
      // Cần convert channel name thành channel ID (có thể cần API khác)
      return await getChannelIdFromName(channelName);
    } else if (channelUrl.includes('youtube.com/@')) {
      const handle = channelUrl.split('youtube.com/@')[1].split('?')[0].split('/')[0];
      return await getChannelIdFromHandle(handle);
    } else if (channelUrl.includes('youtube.com/user/')) {
      const username = channelUrl.split('youtube.com/user/')[1].split('?')[0].split('/')[0];
      return await getChannelIdFromUsername(username);
    }

    if (!channelId) {
      throw new Error("Không thể xác định Channel ID từ URL");
    }

    // Lấy thông tin kênh từ RSS feed
    const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
    const response = await axios.get(rssUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      timeout: 10000
    });

    const dom = new JSDOM(response.data, { contentType: "text/xml" });
    const document = dom.window.document;
    
    const channelTitle = document.querySelector('title')?.textContent || 'Unknown Channel';
    const latestVideo = document.querySelector('entry');
    
    if (!latestVideo) {
      throw new Error("Không tìm thấy video nào trong kênh");
    }

    const videoId = latestVideo.querySelector('yt\\:videoId, videoId')?.textContent;
    const videoTitle = latestVideo.querySelector('title')?.textContent;
    const published = latestVideo.querySelector('published')?.textContent;
    const link = latestVideo.querySelector('link')?.getAttribute('href');

    return {
      channelId,
      channelTitle,
      latestVideo: {
        videoId,
        title: videoTitle,
        published: published,
        link: link
      }
    };
  } catch (error) {
    console.error("Lỗi khi lấy thông tin kênh YouTube:", error.message);
    throw error;
  }
}

/**
 * Lấy Channel ID từ channel name (cần implement)
 */
async function getChannelIdFromName(channelName) {
  // Implement logic để convert channel name thành channel ID
  // Có thể sử dụng YouTube Data API hoặc scraping
  throw new Error("Chức năng này cần được implement");
}

/**
 * Lấy Channel ID từ handle (cần implement)
 */
async function getChannelIdFromHandle(handle) {
  // Implement logic để convert handle thành channel ID
  throw new Error("Chức năng này cần được implement");
}

/**
 * Lấy Channel ID từ username (cần implement)
 */
async function getChannelIdFromUsername(username) {
  // Implement logic để convert username thành channel ID
  throw new Error("Chức năng này cần được implement");
}

/**
 * Kiểm tra video mới từ các kênh đã đăng ký
 */
export async function checkYouTubeNotifications(api) {
  const groupSettings = readGroupSettings();
  
  for (const threadId of Object.keys(groupSettings)) {
    const groupSetting = groupSettings[threadId];
    
    if (!groupSetting.youtubeNotificationEnabled || !groupSetting.youtubeNotificationChannels) {
      continue;
    }

    const channels = groupSetting.youtubeNotificationChannels;
    
    for (const channelId of Object.keys(channels)) {
      try {
        const channelInfo = channels[channelId];
        const channelData = await getYouTubeChannelInfo(channelInfo.url);
        
        const latestVideoId = channelData.latestVideo.videoId;
        const cacheKey = `${threadId}_${channelId}_${latestVideoId}`;
        
        // Kiểm tra xem video này đã được thông báo chưa
        if (!videoNotificationCache.has(cacheKey)) {
          // Video mới, gửi thông báo
          await sendYouTubeNotification(api, threadId, channelData);
          
          // Lưu vào cache và file
          videoNotificationCache.set(cacheKey, Date.now());
          saveVideoCache();
          
          // Cleanup cache cũ (giữ lại 24h)
          cleanupVideoCache();
        }
      } catch (error) {
        console.error(`Lỗi khi kiểm tra kênh ${channelId} cho nhóm ${threadId}:`, error.message);
      }
    }
  }
}

/**
 * Gửi thông báo video mới
 */
async function sendYouTubeNotification(api, threadId, channelData) {
  try {
    const message = {
      threadId: threadId,
      type: MessageType.GroupMessage,
    };

    const notificationText = channelData.latestVideo.link;

    await api.sendMessage({
      msg: notificationText
    }, threadId, MessageType.GroupMessage);

    console.log(`✅ Đã gửi thông báo video mới từ ${channelData.channelTitle} đến nhóm ${threadId}`);
  } catch (error) {
    console.error(`Lỗi khi gửi thông báo đến nhóm ${threadId}:`, error.message);
  }
}

/**
 * Cleanup cache cũ và lưu vào file
 */
function cleanupVideoCache() {
  const now = Date.now();
  const oneDayMs = 24 * 60 * 60 * 1000;
  
  for (const [key, timestamp] of videoNotificationCache.entries()) {
    if (now - timestamp > oneDayMs) {
      videoNotificationCache.delete(key);
    }
  }
  
  // Lưu cache sau khi cleanup
  saveVideoCache();
}

/**
 * Xử lý lệnh tbytb để quản lý kênh thông báo
 */
export async function handleYouTubeNotificationCommand(api, message, groupSettings, isAdminBot) {
  const content = removeMention(message);
  const prefix = getGlobalPrefix();
  const threadId = message.threadId;

  if (!content.includes(`${prefix}tbytb`)) {
    return false;
  }

  if (!isAdminBot) {
    await sendMessageWarning(api, message, "Chỉ có admin mới được sử dụng lệnh này!");
    return true;
  }

  const args = content.replace(`${prefix}tbytb`, "").trim().split(" ");
  const action = args[0];

  switch (action) {
    case "on":
      groupSettings[threadId].youtubeNotificationEnabled = true;
      await sendMessageComplete(api, message, "✅ Đã bật thông báo video YouTube mới!");
      break;

    case "off":
      groupSettings[threadId].youtubeNotificationEnabled = false;
      await sendMessageComplete(api, message, "❌ Đã tắt thông báo video YouTube mới!");
      break;

    case "add":
      if (args.length < 2) {
        await sendMessageWarning(api, message, "Vui lòng cung cấp URL kênh YouTube!\nVí dụ: .tbytb add https://youtube.com/channel/UC...");
        break;
      }
      
      const channelUrl = args[1];
      try {
        const channelData = await getYouTubeChannelInfo(channelUrl);
        const channelId = channelData.channelId;
        
        if (groupSettings[threadId].youtubeNotificationChannels[channelId]) {
          await sendMessageWarning(api, message, `Kênh "${channelData.channelTitle}" đã có trong danh sách thông báo!`);
        } else {
          groupSettings[threadId].youtubeNotificationChannels[channelId] = {
            url: channelUrl,
            title: channelData.channelTitle,
            addedAt: Date.now()
          };
          await sendMessageComplete(api, message, `✅ Đã thêm kênh "${channelData.channelTitle}" vào danh sách thông báo!`);
        }
      } catch (error) {
        await sendMessageWarning(api, message, `❌ Lỗi khi thêm kênh: ${error.message}`);
      }
      break;

    case "remove":
      if (args.length < 2) {
        await sendMessageWarning(api, message, "Vui lòng cung cấp Channel ID!\nVí dụ: .tbytb remove UC...");
        break;
      }
      
      const channelIdToRemove = args[1];
      if (groupSettings[threadId].youtubeNotificationChannels[channelIdToRemove]) {
        const channelTitle = groupSettings[threadId].youtubeNotificationChannels[channelIdToRemove].title;
        delete groupSettings[threadId].youtubeNotificationChannels[channelIdToRemove];
        await sendMessageComplete(api, message, `✅ Đã xóa kênh "${channelTitle}" khỏi danh sách thông báo!`);
      } else {
        await sendMessageWarning(api, message, "Không tìm thấy kênh với Channel ID này!");
      }
      break;

    case "list":
      const channels = groupSettings[threadId].youtubeNotificationChannels;
      if (Object.keys(channels).length === 0) {
        await sendMessageComplete(api, message, "📋 Danh sách kênh thông báo trống!");
      } else {
        let listText = "📋 **Danh sách kênh thông báo YouTube:**\n\n";
        let index = 1;
        
        for (const [channelId, channelInfo] of Object.entries(channels)) {
          listText += `${index}. **${channelInfo.title}**\n`;
          listText += `   Channel ID: \`${channelId}\`\n`;
          listText += `   URL: ${channelInfo.url}\n\n`;
          index++;
        }
        
        listText += `**Trạng thái:** ${groupSettings[threadId].youtubeNotificationEnabled ? "✅ Bật" : "❌ Tắt"}`;
        
        await sendMessageComplete(api, message, listText);
      }
      break;

    default:
      const helpText = `📺 **Lệnh quản lý thông báo YouTube:**\n\n` +
        `\`.tbytb on\` - Bật thông báo video mới\n` +
        `\`.tbytb off\` - Tắt thông báo video mới\n` +
        `\`.tbytb add <URL>\` - Thêm kênh YouTube\n` +
        `\`.tbytb remove <ChannelID>\` - Xóa kênh\n` +
        `\`.tbytb list\` - Xem danh sách kênh\n\n` +
        `**Ví dụ:**\n` +
        `\`.tbytb add https://youtube.com/channel/UC...\`\n` +
        `\`.tbytb remove UC1234567890\``;
      
      await sendMessageComplete(api, message, helpText);
      break;
  }

  writeGroupSettings(groupSettings);
  return true;
}

