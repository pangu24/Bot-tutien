import os from "os"; 
import si from "systeminformation";
import { readFileSync } from "fs";
import { join } from "path";
import { getBotId } from "../../index.js";
import { getUserInfoData } from "./user-info.js";
import { createBotInfoImage, clearImagePath } from "../../utils/canvas/index.js";
import { checkForNewVersion, createVersionNotification } from "../../utils/version-checker.js";

const OS_INFO_CACHE_DURATION = 30 * 60 * 1000;
const DISK_INFO_CACHE_DURATION = 5 * 60 * 1000;

let cachedOsInfoResult = { value: null, expires: 0 };
let cachedDiskInfoResult = { value: null, mountPath: null, expires: 0 };
let cachedBotVersion = null;

export async function getBotDetails(api, message, groupSettings = {}) {
  const threadId = message.threadId;
  const uptime = getUptime();
  const memoryUsage = getMemoryUsage();
  const { onConfigs, offConfigs } = getConfigStatus(threadId, groupSettings);
  const botVersion = getBotVersion();
  const botId = getBotId();

  const mountPath = os.platform() === "win32" ? "C:" : "/";
  const [botInfo, osInfoResult, cpuData, cpuTempData, diskInfo, versionInfo] = await Promise.all([
    getUserInfoData(api, botId),
    getOsInfo(),
    si.currentLoad(),
    si.cpuTemperature(),
    getDiskUsageInfo(mountPath),
    checkForNewVersion()
  ]);

  const { osName: cachedOsName, machineName: cachedMachineName } = osInfoResult || {};
  const resolvedOsName = cachedOsName || `${os.platform()} (${os.arch()})`;
  const resolvedMachineName = cachedMachineName || "Không xác định";
  const diskUsage = typeof diskInfo === "string" && diskInfo.trim() ? diskInfo : "N/A";

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedRam = ((totalMem - freeMem) / 1024 / 1024 / 1024).toFixed(1);
  const totalRam = (totalMem / 1024 / 1024 / 1024).toFixed(1);
  const freeRam = (freeMem / 1024 / 1024 / 1024).toFixed(1);

  const cpus = os.cpus();
  const cpuCount = Array.isArray(cpus) ? cpus.length : 0;
  const cpuModel = cpuCount > 0 ? cpus[0].model : "Không xác định";

  const cpuLoad = typeof cpuData?.currentLoad === "number" ? cpuData.currentLoad : 0;
  let cpuTemp = "N/A";
  try {
    if (cpuTempData && typeof cpuTempData.main === "number") {
      cpuTemp = `${Math.round(cpuTempData.main)}°C`;
    } else if (cpuTempData && typeof cpuTempData.core0 === "number") {
      cpuTemp = `${Math.round(cpuTempData.core0)}°C`;
    } else if (cpuTempData && Array.isArray(cpuTempData.cores) && cpuTempData.cores.length > 0) {
      const avgTemp = cpuTempData.cores.reduce((sum, temp) => sum + temp, 0) / cpuTempData.cores.length;
      cpuTemp = `${Math.round(avgTemp)}°C`;
    }
  } catch (error) {
    console.log('CPU temp error:', error.message);
    cpuTemp = "N/A";
  }

  const botStats = {
    version: botVersion,
    os: resolvedOsName,
    machine: resolvedMachineName,
    memoryUsage,
    cpu: `${cpuCount} Cores - Utilization ${cpuLoad.toFixed(1)}%`,
    ram: `${usedRam} GB / ${totalRam} GB (Free ${freeRam} GB)`,
    cpuModel,
    cpuTemp: cpuTemp,
    disk: diskUsage
  };

  let imagePath = null;
  try {
    imagePath = await createBotInfoImage(botInfo, uptime, botStats, onConfigs, offConfigs);
    await api.sendMessage({ msg: "", attachments: [imagePath] }, threadId, message.type);
    
    // Kiểm tra và hiển thị thông báo phiên bản mới
    if (versionInfo.hasUpdate) {
      const versionNotification = createVersionNotification(versionInfo);
      await api.sendMessage({ msg: versionNotification }, threadId, message.type);
    }
  } catch (error) {
    console.error("Lỗi khi tạo hình ảnh thông tin bot:", error);
  } finally {
    if (imagePath) await clearImagePath(imagePath);
  }
}

async function getOsInfo() {
  const now = Date.now();
  if (cachedOsInfoResult.value && now < cachedOsInfoResult.expires) {
    return cachedOsInfoResult.value;
  }

  try {
    // Sử dụng systeminformation để lấy thông tin chính xác
    const [osInfo, systemInfo] = await Promise.all([
      si.osInfo(),
      si.system()
    ]);
    const arch = os.arch();
    
    let osName = osInfo.distro || osInfo.platform || "Unknown";
    
    // Xử lý tên Windows
    if (osInfo.platform === 'win32') {
      // Kiểm tra Windows Server
      const isServer = systemInfo.model && 
        (systemInfo.model.toLowerCase().includes('server') || 
         systemInfo.model.toLowerCase().includes('windows server'));
      
      if (osInfo.release) {
        if (osInfo.release.includes('Windows Server')) {
          osName = osInfo.release;
        } else if (isServer) {
          // Phát hiện Windows Server từ model
          const version = osInfo.release.split('.')[0];
          switch (version) {
            case '10':
              osName = 'Windows Server 2016/2019/2022';
              break;
            case '6':
              const build = osInfo.build;
              if (build && build.includes('9200')) {
                osName = 'Windows Server 2012';
              } else if (build && build.includes('9600')) {
                osName = 'Windows Server 2012 R2';
              } else {
                osName = 'Windows Server 2008/2012';
              }
              break;
            default:
              osName = `Windows Server ${version}`;
          }
        } else {
          // Windows Desktop
          if (osInfo.release.includes('Windows')) {
            osName = osInfo.release;
          } else {
            const version = osInfo.release.split('.')[0];
            const build = osInfo.build;
            
            if (version === '10') {
              // Phân biệt Windows 10 và 11
              if (build && parseInt(build) >= 22000) {
                osName = 'Windows 11';
              } else {
                osName = 'Windows 10';
              }
            } else {
              osName = `Windows ${version}`;
            }
          }
        }
      } else {
        osName = isServer ? 'Windows Server' : 'Windows';
      }
    }
    
    // Xử lý tên macOS
    if (osInfo.platform === 'darwin') {
      if (osInfo.release && osInfo.release.includes('macOS')) {
        osName = osInfo.release;
      } else {
        osName = `macOS ${osInfo.release || 'Unknown'}`;
      }
    }
    
    // Xử lý tên Linux distro
    if (osInfo.platform === 'linux') {
      // Ưu tiên sử dụng thông tin từ systeminformation
      if (osInfo.distro) {
        osName = osInfo.distro;
        
        // Cải thiện tên distro
        if (osInfo.distro.toLowerCase().includes('ubuntu')) {
          osName = `Ubuntu ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('debian')) {
          osName = `Debian ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('centos')) {
          osName = `CentOS ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('red hat') || osInfo.distro.toLowerCase().includes('rhel')) {
          osName = `Red Hat Enterprise Linux ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('fedora')) {
          osName = `Fedora ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('arch')) {
          osName = 'Arch Linux';
        } else if (osInfo.distro.toLowerCase().includes('opensuse')) {
          osName = `openSUSE ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('suse')) {
          osName = `SUSE Linux ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('alpine')) {
          osName = `Alpine Linux ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('kali')) {
          osName = `Kali Linux ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('mint')) {
          osName = `Linux Mint ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('elementary')) {
          osName = `elementary OS ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('manjaro')) {
          osName = `Manjaro ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('pop!_os')) {
          osName = `Pop!_OS ${osInfo.release || ''}`.trim();
        } else if (osInfo.distro.toLowerCase().includes('zorin')) {
          osName = `Zorin OS ${osInfo.release || ''}`.trim();
        } else {
          // Giữ nguyên tên distro nếu không khớp với các case trên
          osName = osInfo.distro;
        }
      } else {
        // Fallback: đọc từ /etc/os-release
        try {
          const osRelease = readFileSync('/etc/os-release', 'utf8');
          const lines = osRelease.split('\n');
          let prettyName = '';
          let name = '';
          
          for (const line of lines) {
            if (line.startsWith('PRETTY_NAME=')) {
              prettyName = line.split('=')[1].replace(/"/g, '');
              break;
            } else if (line.startsWith('NAME=') && !name) {
              name = line.split('=')[1].replace(/"/g, '');
            }
          }
          
          osName = prettyName || name || 'Linux';
        } catch (error) {
          osName = 'Linux';
        }
      }
    }
    
    const machineSegments = [systemInfo.manufacturer, systemInfo.model]
      .map(segment => (segment || "").trim())
      .filter(Boolean);

    if (systemInfo.version) {
      const version = systemInfo.version.trim();
      if (version && !machineSegments.includes(version)) {
        machineSegments.push(version);
      }
    }

    const machineName = machineSegments.join(" ").trim() || "Không xác định";

    const result = {
      osName: `${osName} (${arch})`,
      machineName
    };

    cachedOsInfoResult = {
      value: result,
      expires: now + OS_INFO_CACHE_DURATION
    };

    return result;
  } catch (error) {
    console.error('Lỗi khi lấy thông tin OS:', error);
    // Fallback về phương pháp cũ
    const platform = os.platform();
    const arch = os.arch();

    let typeOs = "Unknown";

    switch (platform) {
      case "win32":
        typeOs = "Windows";
        break;
      case "darwin":
        typeOs = "macOS";
        break;
      case "linux":
        typeOs = "Linux";
        break;
      default:
        typeOs = platform;
        break;
    }

    const fallbackResult = {
      osName: `${typeOs} (${arch})`,
      machineName: 'Không xác định'
    };

    cachedOsInfoResult = {
      value: fallbackResult,
      expires: now + OS_INFO_CACHE_DURATION
    };

    return fallbackResult;
  }
}

async function getDiskUsageInfo(mountPath) {
  const now = Date.now();
  const normalizedMount = (mountPath || "").toLowerCase();

  if (
    cachedDiskInfoResult.value &&
    cachedDiskInfoResult.mountPath === normalizedMount &&
    now < cachedDiskInfoResult.expires
  ) {
    return cachedDiskInfoResult.value;
  }

  let diskUsage = "N/A";

  try {
    const fsInfo = await si.fsSize();
    if (Array.isArray(fsInfo) && fsInfo.length > 0) {
      let diskItem = fsInfo[0];
      const match = fsInfo.find(item => {
        const mount = (item.mount || item.fs || "").toString().toLowerCase();
        return mount.startsWith(normalizedMount);
      });
      if (match) {
        diskItem = match;
      }

      const total = Number(diskItem.size || 0);
      const used = Number(diskItem.used || 0);
      const available = Math.max(total - used, 0);

      if (total > 0) {
        const usedGb = (used / 1024 / 1024 / 1024).toFixed(1);
        const totalGb = (total / 1024 / 1024 / 1024).toFixed(1);
        const freeGb = (available / 1024 / 1024 / 1024).toFixed(1);
        diskUsage = `${usedGb}GB / ${totalGb}GB (Free ${freeGb}GB)`;
      }
    }
  } catch (error) {
    console.error("Lỗi khi lấy thông tin dung lượng đĩa:", error);
  }

  cachedDiskInfoResult = {
    value: diskUsage,
    mountPath: normalizedMount,
    expires: now + DISK_INFO_CACHE_DURATION
  };

  return diskUsage;
}

function getUptime() {
  const uptimeInSeconds = process.uptime();
  const days = Math.floor(uptimeInSeconds / 86400);
  const hours = Math.floor((uptimeInSeconds % 86400) / 3600);
  const minutes = Math.floor((uptimeInSeconds % 3600) / 60);
  const seconds = Math.floor(uptimeInSeconds % 60);

  return `${days} ngày, ${hours} giờ, ${minutes} phút, ${seconds} giây`;
}

function getMemoryUsage() {
  const usedMem = process.memoryUsage().heapUsed;
  return `${Math.round((usedMem / 1024 / 1024) * 100) / 100} MB`;
}

function getConfigStatus(threadId, groupSettings) {
  const settings = groupSettings[threadId] || {};
  const onConfigs = [];
  const offConfigs = [];

  Object.entries(settings)
    .filter(([key, value]) => typeof value === "boolean")
    .forEach(([key, value]) => {
      const status = value ? "✅" : "❌";
      const configLine = `${getSettingEmoji(key)} ${getSettingName(key)}: ${status}`;
      if (value) {
        onConfigs.push(configLine);
      } else {
        offConfigs.push(configLine);
      }
    });

  return { onConfigs, offConfigs };
}

function getBotVersion() {
  if (cachedBotVersion) {
    return cachedBotVersion;
  }

  try {
    const packageJson = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
    cachedBotVersion = packageJson.version || "Không xác định";
  } catch (error) {
    console.error("Lỗi khi đọc phiên bản bot:", error);
    cachedBotVersion = "Không xác định";
  }

  return cachedBotVersion;
}

function getSettingEmoji(settingKey) {
  const emojiMap = {
    antiSpam: "🔰",
    removeLinks: "🔗",
    filterBadWords: "🚫",
    welcomeGroup: "👋",
    byeGroup: "👋",
    learnEnabled: "💡",
    replyEnabled: "💬",
    activeBot: "🤖",
    activeGame: "🎮",
    memberApprove: "👥",
    antiNude: "🚫",
    antiUndo: "🚫",
    sendTask: "🔔",
    ifMentioned : "💬",
    enableDownload: "🔗",
    enableVideoSticker: "🎬",
    youtubeNotificationEnabled: "📺",
    createKickImage: "👢",
    createBlockImage: "🚫",
  };
  return emojiMap[settingKey] || "⚙️";
}

export function getSettingName(settingKey) {
  const nameMap = {
    activeBot: "Tương tác với thành viên",
    activeGame: "bật xử lý tương tác trò chơi",
    antiSpam: "Chống spam",
    removeLinks: "Chặn liên kết",
    filterBadWords: "Xoá tin nhắn thô tục",
    welcomeGroup: "Chào thành viên mới",
    byeGroup: "Báo thành viên rời nhóm",
    learnEnabled: "Học máy",
    replyEnabled: "Trả lời tin nhắn nhóm",
    onlyText: "Chỉ được nhắn tin văn bản",
    memberApprove: "Phê duyệt thành viên mới",
    antiNude: "Chống ảnh nhạy cảm",
    antiUndo: "Chống thu hồi tin nhắn",
    sendTask: "Gửi nội dung tự động",
    ifMentioned: "Trả lời tin nhắn nhắc đến",
    enableDownload: "Nhận diện và tải nội dung",
    enableVideoSticker: "Cho phép tạo sticker video",
    youtubeNotificationEnabled: "thông báo video youtube mới",
    createKickImage: "Tạo ảnh khi kick thành viên",
    createBlockImage: "Tạo ảnh khi block thành viên",
  };
  return nameMap[settingKey] || settingKey;
}
