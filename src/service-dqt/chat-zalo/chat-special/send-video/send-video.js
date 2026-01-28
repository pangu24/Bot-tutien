import axios from "axios";
import { MessageMention } from "zlbotdqt";
import fs from "fs";
import path from "path";
import { removeMention } from "../../../../utils/format-util.js";

// Cấu hình chung
const CONFIG = {
  baseDataPath: path.resolve(
    process.cwd(),
    "src",
    "service-dqt",
    "chat-zalo",
    "chat-special",
    "send-video",
    "data-api"
  ),
  checkTimeout: 3000,
  listFailureCooldown: 5 * 60 * 1000,
};

const NETWORK_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

const ACCEPTABLE_STATUSES = new Set([200, 201, 202, 203, 204, 205, 206, 301, 302, 303, 307, 308]);

const URL_CACHE_SUCCESS_TTL = 60 * 60 * 1000;
const URL_CACHE_FAILURE_TTL = 10 * 60 * 1000;
const URL_CACHE_MAX_ENTRIES = 2000;

const urlValidationCache = new Map();
const listProcessingState = new Map();

const getCachedUrlValidation = (url) => {
  const cached = urlValidationCache.get(url);
  if (!cached) {
    return null;
  }

  if (cached.expiresAt <= Date.now()) {
    urlValidationCache.delete(url);
    return null;
  }

  return cached.result;
};

const setCachedUrlValidation = (url, result, ttl) => {
  if (urlValidationCache.size >= URL_CACHE_MAX_ENTRIES) {
    const oldestKey = urlValidationCache.keys().next().value;
    if (oldestKey) {
      urlValidationCache.delete(oldestKey);
    }
  }

  urlValidationCache.set(url, {
    result,
    expiresAt: Date.now() + ttl,
  });
};

const acquireListProcessing = (listFilePath) => {
  const state = listProcessingState.get(listFilePath);
  const now = Date.now();

  if (state?.processing) {
    return { allowed: false, reason: "processing" };
  }

  if (state?.cooldownUntil) {
    if (state.cooldownUntil > now) {
      return {
        allowed: false,
        reason: "cooldown",
        retryInMs: state.cooldownUntil - now,
      };
    }

    listProcessingState.delete(listFilePath);
  }

  listProcessingState.set(listFilePath, { processing: true });
  return { allowed: true };
};

const releaseListProcessing = (listFilePath, { success, applyCooldown }) => {
  if (success) {
    listProcessingState.delete(listFilePath);
    return;
  }

  if (applyCooldown) {
    listProcessingState.set(listFilePath, {
      cooldownUntil: Date.now() + CONFIG.listFailureCooldown,
    });
    return;
  }

  listProcessingState.delete(listFilePath);
};

// Cấu hình video
const VIDEO_TYPES = {
  girl: {
    variants: {
      default: { ttl: 300000, list: "vdgirl.txt" },
      sexy: { ttl: 60000, type: "Sexy", list: "vdgirl.txt" },
    },
  },
  sexy: {
    variants: {
      default: { ttl: 60000, list: "vdsexy.txt" },
    },
  },
  anime: {
    variants: {
      default: { ttl: 300000, list: "vdanime.txt" },
    },
  },
  cosplay: {
    variants: {
      default: { ttl: 300000, list: "vdcos.txt" },
    },
  },
  sex: {
    variants: {
      default: { ttl: 60000, list: "vdsex.txt" },
    },
  },
};

const KEYWORD_MAPPING = {
  girl: {
    sexy: ["sexy", "hot", "gợi cảm"]
  },
};

// Các hàm utility
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const checkVideoUrl = async (url) => {
  const cachedResult = getCachedUrlValidation(url);
  if (typeof cachedResult === "boolean") {
    return cachedResult;
  }

  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) {
      setCachedUrlValidation(url, false, URL_CACHE_FAILURE_TTL);
      return false;
    }
  } catch (error) {
    setCachedUrlValidation(url, false, URL_CACHE_FAILURE_TTL);
    return false;
  }

  const headResult = await (async () => {
    try {
      const response = await Promise.race([
        axios.head(url, {
          timeout: CONFIG.checkTimeout,
          maxRedirects: 2,
          headers: NETWORK_HEADERS,
        }),
        delay(CONFIG.checkTimeout).then(() => {
          throw new Error("HEAD timeout");
        }),
      ]);

      return ACCEPTABLE_STATUSES.has(response.status) || (response.status >= 200 && response.status < 400);
    } catch (error) {
      const status = error?.response?.status;

      if (status && (status >= 200 && status < 400)) {
        return true;
      }

      if (status && [405, 501].includes(status)) {
        return null; // server không hỗ trợ HEAD -> thử GET
      }

      return null;
    }
  })();

  if (headResult === true) {
    setCachedUrlValidation(url, true, URL_CACHE_SUCCESS_TTL);
    return true;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CONFIG.checkTimeout);

  let finalResult = false;

  try {
    const response = await fetch(url, {
      method: "GET",
      headers: {
        ...NETWORK_HEADERS,
        Range: "bytes=0-1023",
      },
      signal: controller.signal,
    });

    if (response.body) {
      try {
        await response.body.cancel();
      } catch (error) {
        // bỏ qua lỗi cancel stream
      }
    }

    finalResult = response.ok;
    return finalResult;
  } catch (error) {
    finalResult = false;
    return finalResult;
  } finally {
    clearTimeout(timeout);
    setCachedUrlValidation(
      url,
      finalResult,
      finalResult ? URL_CACHE_SUCCESS_TTL : URL_CACHE_FAILURE_TTL
    );
  }
};

const tryGetVideoUrlFromList = async (listFilePath) => {
  const listLabel = path.basename(listFilePath);

  const state = acquireListProcessing(listFilePath);

  if (!state.allowed) {
    if (state.reason === "processing") {
      console.log(`⏳ Danh sách ${listLabel} đang được kiểm tra, bỏ qua yêu cầu trùng.`);
    } else if (state.reason === "cooldown") {
      const retrySeconds = Math.ceil((state.retryInMs || 0) / 1000);
      console.log(
        `⏳ Danh sách ${listLabel} đang tạm nghỉ ${retrySeconds}s sau lần kiểm tra thất bại.`
      );
    }

    return { status: state.reason };
  }

  let success = false;
  let applyCooldown = false;

  try {
    if (!fs.existsSync(listFilePath)) {
      console.log(`⚠️ File list không tồn tại: ${listFilePath}`);
      return { status: "missing" };
    }

    console.log(`📁 Đọc video từ list file ${listLabel}...`);

    const videoList = fs
      .readFileSync(listFilePath, "utf-8")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    if (videoList.length === 0) {
      console.log(`⚠️ File list ${listLabel} trống`);
      applyCooldown = true;
      return { status: "empty" };
    }

    let attempts = 0;
    const maxAttempts = Math.min(10, videoList.length);

    while (attempts < maxAttempts) {
      const randomIndex = Math.floor(Math.random() * videoList.length);
      const videoUrl = videoList[randomIndex].trim();

      if (videoUrl) {
        const isValid = await checkVideoUrl(videoUrl);

        if (isValid) {
          success = true;
          return { status: "ok", url: videoUrl };
        } else {
          console.log(`⚠️ Video URL không hợp lệ: ${videoUrl.substring(0, 50)}...`);
        }
      }

      attempts++;
    }

    console.log(`⚠️ Không tìm thấy video hợp lệ trong list ${listLabel}`);
    applyCooldown = true;
    return { status: "no-valid" };
  } catch (error) {
    console.error(`❌ Lỗi khi xử lý video từ list ${listLabel}:`, error);
    applyCooldown = true;
    return { status: "error", error };
  } finally {
    releaseListProcessing(listFilePath, { success, applyCooldown });
  }
};

// Lấy video từ danh sách file
async function handleVideoFromList(api, message, config, senderName, senderId, type) {
  try {
    const listFile = config.variantConfig.list;
    if (!listFile) {
      console.log("⚠️ Không có list file cấu hình cho biến thể video");
      return { status: "missing-config" };
    }

    const listFilePath = path.join(CONFIG.baseDataPath, listFile);
    const result = await tryGetVideoUrlFromList(listFilePath);

    if (result.status !== "ok") {
      return result;
    }

    const variantLabel = config.variant === "default" ? type : config.variant;

    await api.sendVideo({
      videoUrl: result.url,
      threadId: message.threadId,
      threadType: message.type,
      message: {
        text: `[ ${senderName} ] ${config.variant != "default" ? `( ${config.variant} )` : ""}`,
        mentions: [MessageMention(senderId, senderName.length, 2, false)],
      },
      ttl: config.ttl,
    });

    console.log(`✅ Gửi video ${variantLabel} từ list thành công`);
    return { status: "ok" };
  } catch (error) {
    console.error(`❌ Lỗi khi xử lý video từ list:`, error);
    return { status: "error", error };
  }
}

// Hàm chính xử lý video command
export const handleVideoCommand = async (api, message, type) => {
  const { dName: senderName, uidFrom: senderId } = message.data;
  const content = removeMention(message);

  // Lấy config cho loại video
  const config = (() => {
    const typeConfig = VIDEO_TYPES[type];
    if (!typeConfig) return null;

    let variant = "default";
    const typeKeywords = KEYWORD_MAPPING[type];
    
    if (typeKeywords && content) {
      const normalizedContent = content.toLowerCase();
      for (const [variantName, keywords] of Object.entries(typeKeywords)) {
        if (keywords.some(keyword => normalizedContent.includes(keyword))) {
          variant = variantName;
          break;
        }
      }
    }

    const variantConfig = typeConfig.variants[variant];
    if (!variantConfig) {
      const defaultConfig = typeConfig.variants.default;
      if (!defaultConfig) return null;
      
      return {
        variantConfig: defaultConfig,
        ttl: defaultConfig.ttl,
        variant: defaultConfig.type || variant,
      };
    }

    return {
      variantConfig,
      ttl: variantConfig.ttl,
      variant: variantConfig.type || variant,
    };
  })();

  if (!config) return;

  const result = await handleVideoFromList(api, message, config, senderName, senderId, type);

  if (result.status !== "ok") {
    const variantLabel = config.variantConfig.type || config.variant || type;
    let errorMessage = `❌ Hiện tại không tìm thấy video ${variantLabel}. Vui lòng thử lại sau!`;

    if (result.status === "processing") {
      errorMessage = `⏳ Danh sách video ${variantLabel} đang được kiểm tra. Vui lòng chờ trong giây lát!`;
    } else if (result.status === "cooldown") {
      errorMessage = `⏳ Danh sách video ${variantLabel} đang tạm nghỉ sau nhiều lần thất bại. Hãy thử lại sau một lúc!`;
    } else if (result.status === "missing" || result.status === "missing-config") {
      errorMessage = `⚠️ Thiếu danh sách video ${variantLabel}. Vui lòng liên hệ quản trị viên để bổ sung dữ liệu!`;
    }

    await api.sendMessage(
      {
        msg: errorMessage,
        quote: message,
      },
      message.threadId,
      message.type
    );
  }
};

