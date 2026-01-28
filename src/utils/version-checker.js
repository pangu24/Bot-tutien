import https from "https";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Kiểm tra phiên bản mới từ GitHub
 * @returns {Promise<Object>} Thông tin phiên bản mới
 */
export async function checkForNewVersion() {
  try {
    // Đọc package.json để lấy version hiện tại
    const packagePath = join(__dirname, "../../package.json");
    const packageData = JSON.parse(readFileSync(packagePath, "utf8"));
    const currentVersion = packageData.version;

    // Lấy thông tin từ GitHub API
    const latestRelease = await getLatestReleaseFromGitHub();
    
    if (!latestRelease) {
      return {
        hasUpdate: false,
        currentVersion,
        latestVersion: null,
        releaseUrl: null,
        releaseNotes: null
      };
    }

    const latestVersion = latestRelease.tag_name.replace("v", "");
    const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;

    return {
      hasUpdate,
      currentVersion,
      latestVersion,
      releaseUrl: latestRelease.html_url,
      releaseNotes: latestRelease.body || "Không có ghi chú phiên bản"
    };

  } catch (error) {
    console.error("Lỗi khi kiểm tra phiên bản:", error.message);
    return {
      hasUpdate: false,
      currentVersion: "unknown",
      latestVersion: null,
      releaseUrl: null,
      releaseNotes: null,
      error: error.message
    };
  }
}

/**
 * Lấy thông tin release mới nhất từ GitHub
 * @returns {Promise<Object|null>} Thông tin release
 */
function getLatestReleaseFromGitHub() {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: "api.github.com",
      path: "/repos/kiahood3/NQD_share_mod/releases/latest",
      method: "GET",
      headers: {
        "User-Agent": "ZaloBot-DQT",
        "Accept": "application/vnd.github.v3+json"
      }
    };

    const req = https.request(options, (res) => {
      let data = "";

      res.on("data", (chunk) => {
        data += chunk;
      });

      res.on("end", () => {
        try {
          if (res.statusCode === 200) {
            const release = JSON.parse(data);
            resolve(release);
          } else if (res.statusCode === 404) {
            // Không có release nào
            resolve(null);
          } else {
            reject(new Error(`GitHub API error: ${res.statusCode}`));
          }
        } catch (error) {
          reject(error);
        }
      });
    });

    req.on("error", (error) => {
      reject(error);
    });

    req.setTimeout(10000, () => {
      req.destroy();
      reject(new Error("Request timeout"));
    });

    req.end();
  });
}

/**
 * So sánh hai phiên bản
 * @param {string} version1 - Phiên bản 1
 * @param {string} version2 - Phiên bản 2
 * @returns {number} -1 nếu version1 < version2, 0 nếu bằng, 1 nếu version1 > version2
 */
function compareVersions(version1, version2) {
  // Loại bỏ prerelease tags để so sánh
  const cleanVersion1 = version1.replace(/-.*$/, "");
  const cleanVersion2 = version2.replace(/-.*$/, "");

  const v1Parts = cleanVersion1.split(".").map(Number);
  const v2Parts = cleanVersion2.split(".").map(Number);

  const maxLength = Math.max(v1Parts.length, v2Parts.length);

  for (let i = 0; i < maxLength; i++) {
    const v1Part = v1Parts[i] || 0;
    const v2Part = v2Parts[i] || 0;

    if (v1Part > v2Part) return 1;
    if (v1Part < v2Part) return -1;
  }

  // Nếu version chính bằng nhau, so sánh prerelease
  const isPrerelease1 = version1.includes("-");
  const isPrerelease2 = version2.includes("-");

  if (isPrerelease1 && !isPrerelease2) return -1;
  if (!isPrerelease1 && isPrerelease2) return 1;

  return 0;
}

/**
 * Tạo thông báo phiên bản mới
 * @param {Object} versionInfo - Thông tin phiên bản
 * @returns {string} Thông báo
 */
export function createVersionNotification(versionInfo) {
  if (!versionInfo.hasUpdate) {
    return "";
  }

  const { currentVersion, latestVersion, releaseUrl, releaseNotes } = versionInfo;

  let notification = `\n🆕 **CÓ PHIÊN BẢN MỚI!**\n`;
  notification += `📦 Phiên bản hiện tại: \`${currentVersion}\`\n`;
  notification += `🚀 Phiên bản mới nhất: \`${latestVersion}\`\n`;
  notification += `🔗 Tải về: ${releaseUrl}\n`;

  if (releaseNotes && releaseNotes.length > 0) {
    // Giới hạn độ dài ghi chú
    const shortNotes = releaseNotes.length > 200 
      ? releaseNotes.substring(0, 200) + "..." 
      : releaseNotes;
    notification += `📝 Ghi chú: ${shortNotes}\n`;
  }

  notification += `\n💡 Sử dụng lệnh \`.update\` để cập nhật (nếu có hỗ trợ tự động)`;

  return notification;
}
