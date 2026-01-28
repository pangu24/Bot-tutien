import fs from "fs";
import path from "path";
import { getGlobalPrefix } from "../../../service.js";
import {
  checkExstentionFileRemote,
  deleteFile,
  downloadFile
} from "../../../../utils/util.js";
import { MessageMention } from "../../../../api-zalo/index.js";
import { tempDir } from "../../../../utils/io-json.js";
import { removeMention } from "../../../../utils/format-util.js";
import { getVideoMetadata } from "../../../../api-zalo/utils.js";
import { isAdmin } from "../../../../index.js";
import { convertToWebp, createCleanWebpAnimation, convertGifToWebp } from "./create-webp.js";
import { removeBackground } from "../../../utilities/remove-background.js";
import {
  uploadStickerToR2,
  canAttemptR2Upload
} from "../../../storage/r2-service.js";
import sharp from "sharp";

/**
 * Kiểm tra URL có phải là media hợp lệ Không
 */
async function isValidMediaUrl(url) {
  try {
    if (!/^https:\/\//i.test(url)) {
      return {
        isValid: false,
        isVideo: false,
      };
    }
    const ext = await checkExstentionFileRemote(url);
    if (!ext) {
      return {
        isValid: false,
        isVideo: false,
      };
    }
    if (ext === "mp4" || ext === "mov" || ext === "webm") {
      return {
        isValid: true,
        isVideo: true,
      };
    } else if (ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "gif" || ext === "webp" || ext === "jxl") {
      return {
        isValid: true,
        isVideo: false,
      };
    } else {
      return {
        isValid: false,
        isVideo: false,
      };
    }
  } catch (error) {
    console.error("Lỗi khi kiểm tra URL:", error);
    return {
      isValid: false,
      isVideo: false,
    };
  }
}

/**
 * Xử lý tạo và gửi sticker từ URL hoặc local path
 */
async function processAndSendSticker(api, message, mediaSource) {
  const senderName = message.data.dName;
  const senderId = message.data.uidFrom;
  let pathSticker = path.join(tempDir, `sticker_${Date.now()}.templink`);
  let pathWebp = path.join(tempDir, `sticker_${Date.now()}.webp`);
  let isLocalFile = false;
  let shouldCleanupSource = false;

  try {
    try {
      await fs.promises.access(mediaSource);
      isLocalFile = true;
    } catch {
      isLocalFile = false;
    }

    if (!isLocalFile) {
      const ext = await checkExstentionFileRemote(mediaSource);
      pathSticker = path.join(tempDir, `sticker_${Date.now()}.${ext}`);
      await downloadFile(mediaSource, pathSticker);
      shouldCleanupSource = true;
    } else {
      pathSticker = mediaSource;
      if (pathSticker.startsWith(tempDir)) {
        shouldCleanupSource = true;
      }
    }

    // Kiểm tra file có tồn tại và có kích thước > 0
    const fileStats = await fs.promises.stat(pathSticker);
    if (fileStats.size === 0) {
      throw new Error("File tải về có kích thước 0 bytes");
    }

    // Kiểm tra loại file để chọn phương thức xử lý phù hợp
    const fileExt = path.extname(pathSticker).toLowerCase();
    const isVideoFile = ['.mp4', '.mov', '.webm'].includes(fileExt);
    const isGifFile = fileExt === '.gif';
    
    if (isVideoFile) {
      console.log("🎬 Phát hiện video, sử dụng phương thức xử lý sạch để tránh ghosting");
      await createCleanWebpAnimation(pathSticker, pathWebp);
    } else if (isGifFile) {
      console.log("🎭 Phát hiện GIF, giữ nguyên nền trong suốt");
      await convertGifToWebp(pathSticker, pathWebp);
    } else {
      console.log("🖼️ Phát hiện hình ảnh, sử dụng phương thức xử lý thông thường");
      await convertToWebp(pathSticker, pathWebp);
    }

    // Kiểm tra WebP đã được tạo thành công
    const webpStats = await fs.promises.stat(pathWebp);
    if (webpStats.size === 0) {
      throw new Error("WebP được tạo có kích thước 0 bytes");
    }

    let finalUrl = null;
    let uploadedToR2 = false;

    // Kiểm tra kích thước file để quyết định phương thức upload
    const fileSizeInMB = webpStats.size / (1024 * 1024);
    const shouldUseR2 = fileSizeInMB >= 3 && canAttemptR2Upload();

    if (shouldUseR2) {
      console.log(`📦 File lớn (${fileSizeInMB.toFixed(2)}MB), upload lên R2...`);
      const r2Result = await uploadStickerToR2(pathWebp);

      if (r2Result.success) {
        uploadedToR2 = true;
        finalUrl = r2Result.url;
        console.log(`✅ Upload sticker lên R2 thành công: ${finalUrl}`);
      } else if (r2Result.skipped) {
        console.log(`⚠️ Bỏ qua upload R2: ${r2Result.reason || "unknown"}`);
      } else {
        console.error(`❌ Upload R2 thất bại: ${r2Result.error}`);
      }
    } else if (fileSizeInMB >= 3) {
      console.log(`⚠️ File lớn (${fileSizeInMB.toFixed(2)}MB) nhưng R2 chưa được cấu hình, upload qua Zalo`);
    } else {
      console.log(`📎 File nhỏ (${fileSizeInMB.toFixed(2)}MB), upload qua Zalo`);
    }

    if (!uploadedToR2) {
      const linkUploadZalo = await api.uploadAttachment([pathWebp], message.threadId, message.type);
      finalUrl = linkUploadZalo[0].fileUrl || linkUploadZalo[0].normalUrl;
    }

    const stickerData = await getVideoMetadata(pathWebp);

    // Tạo message text
    const messageText = `${senderName} Sticker của bạn đây!`;

    await api.sendMessage(
      {
        msg: messageText,
        quote: message,
        mentions: [MessageMention(senderId, senderName.length, 0)],
        ttl: 300000,
      },
      message.threadId,
      message.type
    );

    await api.sendCustomSticker(
      message,
      finalUrl,
      finalUrl,
      stickerData.width,
      stickerData.height
    );

    return true;
  } catch (error) {
    console.error("Lỗi khi xử lý sticker:", error);
    throw error;
  } finally {
    if (shouldCleanupSource) {
      await deleteFile(pathSticker);
    }
    await deleteFile(pathWebp);
  }
}


/**
 * Xử lý lệnh tạo sticker
 */
export async function handleStickerCommand(api, message) {
  const quote = message.data.quote;
  const senderName = message.data.dName;
  const senderId = message.data.uidFrom;
  const threadId = message.threadId;
  const isAdminLevelHighest = isAdmin(senderId);
  const isAdminBot = isAdmin(senderId, threadId);
  const content = removeMention(message);
  const prefix = getGlobalPrefix();
  const tempPath = path.join(tempDir, `sticker_${Date.now()}.png`);


  if (!quote) {
    await api.sendMessage(
      {
        msg: `${senderName}, Hãy reply vào tin nhắn chứa ảnh hoặc video cần tạo sticker và dùng lại lệnh ${prefix}sticker.`,
        quote: message,
        mentions: [MessageMention(senderId, senderName.length, 0)],
        ttl: 30000,
      },
      message.threadId,
      message.type
    );
    return;
  }

  const attach = quote.attach;
  if (!attach) {
    await api.sendMessage(
      {
        msg: `${senderName}, Không có đính kèm nào trong nội dung reply của bạn.`,
        quote: message,
        mentions: [MessageMention(senderId, senderName.length, 0)],
        ttl: 30000,
      },
      message.threadId,
      message.type
    );
    return;
  }

  try {
    const attachData = JSON.parse(attach);
    const mediaUrl = attachData.hdUrl || attachData.href;

    if (!mediaUrl) {
      await api.sendMessage(
        {
          msg: `${senderName}, Không tìm thấy URL trong đính kèm của tin nhắn bạn đã reply.`,
          quote: message,
          mentions: [MessageMention(senderId, senderName.length, 0)],
          ttl: 30000,
        },
        message.threadId,
        message.type
      );
      return;
    }

    const decodedUrl = decodeURIComponent(mediaUrl.replace(/\\\//g, "/"));

    if (!/^https:\/\//i.test(decodedUrl)) {
      await api.sendMessage(
        {
          msg: `${senderName}, URL sticker phải bắt đầu bằng https:// thì mới xử lý được.`,
          quote: message,
          mentions: [MessageMention(senderId, senderName.length, 0)],
          ttl: 30000,
        },
        message.threadId,
        message.type
      );
      return;
    }

    const mediaCheck = await isValidMediaUrl(decodedUrl);
    if (!mediaCheck.isValid) {
      console.error("URL Không hợp lệ:", decodedUrl);
      await api.sendMessage(
        {
          msg: `${senderName}, URL trong tin nhắn bạn reply Không phải là ảnh, GIF hoặc video hợp lệ.`,
          quote: message,
          mentions: [MessageMention(senderId, senderName.length, 0)],
          ttl: 30000,
        },
        message.threadId,
        message.type
      );
      return;
    }

    const isVideo = mediaCheck.isVideo;
    const isXoaPhong = content.includes("xp");

    if (isXoaPhong && isVideo) {
      await api.sendMessage(
        {
          msg: `${senderName} Chưa hỗ trợ xóa phong cho sticker video!`,
          quote: message,
          mentions: [MessageMention(senderId, senderName.length, 0)],
          ttl: 6000,
        },
        message.threadId,
        message.type
      );
      return;
    }

    // Kiểm tra setting enableVideoSticker cho nhóm
    let currentGroupSettings = null;
    try {
      const groupSettingsPath = path.join(
        process.cwd(),
        "assets",
        "data",
        "group_settings.json"
      );

      if (fs.existsSync(groupSettingsPath)) {
        const groupSettingsRaw = await fs.promises.readFile(groupSettingsPath, "utf8");
        const groupSettings = JSON.parse(groupSettingsRaw);
        currentGroupSettings = groupSettings[threadId];
      }
    } catch (settingsError) {
      console.warn("⚠️ Không thể đọc cấu hình group_settings.json:", settingsError.message);
    }

    if (mediaCheck.isVideo && (!currentGroupSettings || !currentGroupSettings.enableVideoSticker)) {
      await api.sendMessage(
        {
          msg: `${senderName}, Nhóm này chưa bật tính năng tạo sticker video. Liên hệ admin để bật tính năng này.`,
          quote: message,
          mentions: [MessageMention(senderId, senderName.length, 0)],
          ttl: 30000,
        },
        message.threadId,
        message.type
      );
      return;
    }

    await api.sendMessage(
      {
        msg: `${senderName} Ok, đang tạo sticker, chờ bố một chút!`,
        quote: message,
        mentions: [MessageMention(senderId, senderName.length, 0)],
        ttl: 6000,
      },
      message.threadId,
      message.type
    );

    if (isXoaPhong) {
      const imageData = await removeBackground(decodedUrl);
      if (!imageData) {
        await api.sendMessage(
          {
            msg: `${senderName}, Ựa, xóa phông lỗi hoặc hết cụ mịa ròi.`,
            quote: message,
            mentions: [MessageMention(senderId, senderName.length, 0)],
            ttl: 30000,
          },
          message.threadId,
          message.type
        );
        return;
      }
      fs.writeFileSync(tempPath, imageData);
      await processAndSendSticker(api, message, tempPath);
    } else {
      await processAndSendSticker(api, message, decodedUrl);
    }
  } catch (error) {
    console.error("Lỗi khi xử lý lệnh sticker:", error);
    await api.sendMessage(
      {
        msg: `${senderName} Lỗi Khi Xử Lý Lệnh Sticker -> ${error.message}`,
        quote: message,
        mentions: [MessageMention(senderId, senderName.length, 0)],
        ttl: 30000,
      },
      message.threadId,
      message.type
    );
  } finally {
    await deleteFile(tempPath);
  }
}