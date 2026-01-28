import fs from "fs";
import path from "path";
import axios from "axios";
import sharp from "sharp";
import { MessageMention } from "zlbotdqt";
import { tempDir } from "../../../../utils/io-json.js";
import { removeMention } from "../../../../utils/format-util.js";

// Cấu hình
const CONFIG = {
  saveDir: tempDir,
  baseDataPath: path.resolve(process.cwd(), "src", "service-dqt", "chat-zalo", "chat-special", "send-image", "data"),
  maxAttempts: 30,
  minImageSize: 10,
  downloadTimeout: 1000,
};

// Cấu hình loại ảnh
const IMAGE_TYPES = {
  girl: {
    variants: {
      default: { ttl: 300000, list: "girl.txt" },
      sexy: { ttl: 180000, type: "Sexy", list: "girlsexy.txt" },
      nguc: { ttl: 180000, type: "Ngực", list: "girlnguc.txt" },
      lon: { ttl: 30000, show: false, type: "Butterfly", list: "girllon.txt" },
      nude: { ttl: 30000, type: "Khỏa Thân", list: "girlnude.txt" },
      cosplay: { ttl: 300000, type: "Cosplay", list: "cosplay.txt" },
      anime: { ttl: 300000, type: "Anime", list: "anime.txt" },
    },
    text: "z_thinh_girl.txt",
  },
  boy: {
    variants: {
      default: { ttl: 300000, list: "boy.txt" },
      "6mui": { ttl: 300000, type: "6 Múi", list: "boy6mui.txt" },
    },
    text: "z_thinh_boy.txt",
  },
  cosplay: {
    variants: {
      default: { ttl: 300000, list: "cosplay.txt" },
    },
    text: "z_thinh_cosplay.txt",
  },
  anime: {
    variants: {
      default: { ttl: 300000, list: "anime.txt" },
    },
    text: "z_thinh_anime.txt",
  },
};

const KEYWORD_MAPPING = {
  girl: {
    sexy: ["sexy", "hot", "gợi cảm"],
    nguc: ["nguc", "ngực", "vú", "vu", "dú", "du", "zu", "zú"],
    lon: ["lonofes"],
    // nude: ["nude", "khỏa thân"],
    cosplay: ["cos", "cosplay", "phim ảnh"],
    anime: ["anime", "wibu", "anm"],
  },
  boy: {
    "6mui": ["6mui", "6 múi", "cơ bụng"],
  },
};

async function downloadImage(url, filePath, timeout) {
  try {
    const response = await axios({
      url,
      method: "GET",
      responseType: "stream",
      timeout: timeout,
    });

    return new Promise((resolve, reject) => {
      const writer = fs.createWriteStream(filePath);
      response.data.pipe(writer);

      writer.on("finish", async () => {
        try {
          const fileSizeInKb = fs.statSync(filePath).size / 1024;
          if (fileSizeInKb < CONFIG.minImageSize) {
            fs.unlinkSync(filePath);
            reject(new Error("Kích thước ảnh quá nhỏ"));
            return;
          }

          // Kiểm tra xem ảnh có hợp lệ không bằng cách thử đọc với Sharp
          try {
            const fileData = await fs.promises.readFile(filePath);
            await sharp(fileData).metadata();
            resolve();
          } catch (sharpError) {
            console.error("Lỗi Sharp khi kiểm tra ảnh:", sharpError.message);
            // Nếu Sharp không đọc được, thử convert sang JPEG
            try {
              const fileData = await fs.promises.readFile(filePath);
              const jpegBuffer = await sharp(fileData)
                .jpeg({ quality: 90 })
                .toBuffer();
              await fs.promises.writeFile(filePath, jpegBuffer);
              resolve();
            } catch (convertError) {
              console.error("Lỗi convert ảnh:", convertError.message);
              // Nếu vẫn không được, xóa file và reject
              fs.unlinkSync(filePath);
              reject(new Error("Không thể xử lý định dạng ảnh này"));
            }
          }
        } catch (error) {
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
          reject(error);
        }
      });

      writer.on("error", (err) => {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        reject(err);
      });
    });
  } catch (error) {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    throw error.code === "ECONNABORTED" ? new Error("Hết thời gian chờ khi tải ảnh") : error;
  }
}

function getImageConfig(type, content) {
  const typeConfig = IMAGE_TYPES[type];
  if (!typeConfig) return null;

  let variant = "default";

  const typeKeywords = KEYWORD_MAPPING[type];
  if (typeKeywords) {
    const normalizedContent = content.toLowerCase();
    for (const [variantName, keywords] of Object.entries(typeKeywords)) {
      if (keywords.some((keyword) => normalizedContent.includes(keyword))) {
        variant = variantName;
        break;
      }
    }
  }

  const variantConfig = typeConfig.variants[variant];
  return {
    variantConfig,
    textFile: typeConfig.text,
    ttl: variantConfig.ttl,
    downloadTimeout: variantConfig.downloadTimeout || CONFIG.downloadTimeout,
    variant: variantConfig.type ? variantConfig.type : variant,
  };
}

function readImageList(listFile) {
  const listPath = path.join(CONFIG.baseDataPath, "Image", listFile);
  if (!fs.existsSync(listPath)) {
    throw new Error(`File danh sách ảnh không tồn tại: ${listPath}`);
  }

  const lines = fs
    .readFileSync(listPath, "utf-8")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) {
    throw new Error(`File danh sách ảnh rỗng: ${listPath}`);
  }

  return lines;
}

async function getImageFromList(type, listFile, downloadTimeout) {
  const urls = readImageList(listFile);
  const attempts = Math.min(CONFIG.maxAttempts, urls.length);

  for (let i = 0; i < attempts; i += 1) {
    const randomIndex = Math.floor(Math.random() * urls.length);
    const imageUrl = urls.splice(randomIndex, 1)[0];
    const tempPath = path.join(CONFIG.saveDir, `${type}_${Date.now()}.jpg`);

    try {
      await downloadImage(imageUrl, tempPath, downloadTimeout);
      return { path: tempPath, url: imageUrl };
    } catch (error) {
      if (fs.existsSync(tempPath)) {
        fs.unlinkSync(tempPath);
      }
      console.warn(`⚠️ Không tải được ảnh ${imageUrl}: ${error.message}`);
    }
  }

  throw new Error("Không tìm thấy ảnh hợp lệ trong danh sách");
}

// Thêm hàm mới để lấy danh sách đối số
function getArgumentList(type) {
  const typeConfig = IMAGE_TYPES[type];
  const typeKeywords = KEYWORD_MAPPING[type];
  if (!typeConfig || !typeKeywords) return null;

  // Tạo danh sách mô tả chi tiết cho từng biến thể
  const descriptions = Object.entries(typeKeywords)
    .filter(([variant]) => {
      const variantConfig = typeConfig.variants[variant];
      const isShow = variantConfig?.show ?? true;
      return isShow;
    })
    .map(([variant, keywords]) => {
      return `${typeConfig.variants[variant].type ? `${typeConfig.variants[variant].type}` : "Default"}: ${keywords.join(", ")}`;
    })
    .join("\n");

  return descriptions || null;
}

export async function sendImage(api, message, type) {
  const { dName: senderName, uidFrom: senderId } = message.data;
  const content = removeMention(message);
  const commandParts = content.split(" ");

  if (commandParts.length > 1 && commandParts[1] === "map") {
    const argList = getArgumentList(type);
    if (argList) {
      await api.sendMessage(
        {
          msg: `Các đối số có thể dùng cho lệnh ${type}:\n${argList}`,
          quote: message,
          ttl: 30000,
        },
        message.threadId,
        message.type
      );
    }
    return;
  }

  const config = getImageConfig(type, content);
  if (!config) return;

  const listFile = config.variantConfig.list;
  if (!listFile) {
    console.error("Không cấu hình list file cho biến thể ảnh", type, config.variant);
    return;
  }

  let imagePath;

  try {
    const { path: downloadedPath } = await getImageFromList(type, listFile, config.downloadTimeout);
    imagePath = downloadedPath;

    const thinhPath = path.join(CONFIG.baseDataPath, "Text", config.textFile);
    const thinhList = fs.readFileSync(thinhPath, "utf-8").split("\n").filter(Boolean);
    const randomThing =
      thinhList.length > 0
        ? thinhList[Math.floor(Math.random() * thinhList.length)]
        : "";

    await api.sendMessage(
      {
        msg: `[ ${senderName} ] ${config.variant !== "default" ? `( ${config.variant} )` : ""}\n${randomThing.replaceAll("\\n", "\n")}`,
        mentions: [MessageMention(senderId, senderName.length, 2, false)],
        attachments: [imagePath],
        ttl: config.ttl,
      },
      message.threadId,
      message.type
    );
  } catch (error) {
    console.error("❌ Lỗi gửi ảnh từ danh sách:", error.message);
    await api.sendMessage(
      {
        msg: `❌ Hiện tại không tìm thấy ảnh ${config.variantConfig.type || config.variant || type}. Vui lòng thử lại sau!`,
        quote: message,
        ttl: 30000,
      },
      message.threadId,
      message.type
    );
  } finally {
    if (imagePath && fs.existsSync(imagePath)) {
      fs.unlinkSync(imagePath);
    }
  }
}
