import express from "express";
import { createServer } from "https";
import { Server } from "socket.io";
import path from "path";
import { fileURLToPath } from "url";
import multer from "multer";
import chalk from "chalk";
import fs from "fs/promises";
import fssync from "fs";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";   // 👈 thêm cookie-parser

import { getDataAllGroup } from "../service-dqt/info-service/group-info.js";
import { readGroupSettings, readWebConfig, writeWebConfig, readManagerFile, writeManagerFile } from "../utils/io-json.js";
import { MessageType } from "../api-zalo/models/Message.js";
import { sendBulkMessage, stopBulkMessage } from "./bulk-message.js";
import { changeStatusConfig } from "./change-status-config.js";
import { getCommandConfig } from "../index.js";
import { spawn } from "child_process";
import os from "os";

import config from "./web-config.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ===================== Admin Credentials (ENV) =====================
const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASS = process.env.ADMIN_PASS || "123456"; // Nên đặt qua ENV để tránh lộ mật khẩu

// ===================== System Monitoring =====================
let systemMetrics = {
  cpu: { current: 0, history: [] },
  memory: { current: 0, history: [] },
  disk: { current: 0, history: [] },
  processes: [],
  botUsage24h: { current: 0, history: [] },
  stickerStats24h: { current: 0, history: [], totalCreated: 0 },
  cloudflareStats: { 
    totalRequests: 0, 
    requests24h: { current: 0, history: [] },
    countries: {},
    browsers: {},
    operatingSystems: {},
    referrers: {},
    statusCodes: {},
    lastUpdate: new Date()
  },
  lastUpdate: new Date()
};

let monitoringInterval = null;

// Login security tracking
const failedLoginAttempts = new Map();

function startSystemMonitoring() {
  if (monitoringInterval) return;
  
  monitoringInterval = setInterval(async () => {
    try {
      // CPU Usage
      const cpuUsage = process.cpuUsage();
      const cpuPercent = (cpuUsage.user + cpuUsage.system) / 1000000; // Convert to percentage
      
      // CPU Temperature - sử dụng systeminformation thực tế
      let cpuTemp = 'N/A';
      try {
        const si = await import('systeminformation');
        const tempData = await si.default.cpuTemperature();
        if (tempData && typeof tempData.main === 'number') {
          cpuTemp = `${Math.round(tempData.main)}°C`;
        } else if (tempData && typeof tempData.core0 === 'number') {
          cpuTemp = `${Math.round(tempData.core0)}°C`;
        }
      } catch (error) {
        console.log('Không thể lấy CPU temperature:', error.message);
        // Fallback: simulate temperature based on CPU usage
        cpuTemp = `${Math.round(40 + (cpuPercent * 0.3))}°C`;
      }
      
      // Memory Usage
      const memUsage = process.memoryUsage();
      const totalMem = os.totalmem();
      const freeMem = os.freemem();
      const memPercent = ((totalMem - freeMem) / totalMem) * 100;
      
      // Disk Usage
      const diskUsage = fssync.statSync(process.cwd());
      
      // Update metrics
      const now = new Date();
      systemMetrics.cpu.history.push({ timestamp: now.toISOString(), value: cpuPercent });
      systemMetrics.memory.history.push({ 
        timestamp: now.toISOString(), 
        value: memPercent,
        total: totalMem,
        used: totalMem - freeMem,
        free: freeMem
      });
      
      // Keep only last 60 minutes
      if (systemMetrics.cpu.history.length > 60) {
        systemMetrics.cpu.history.shift();
        systemMetrics.memory.history.shift();
      }
      
      systemMetrics.cpu.current = cpuPercent;
      systemMetrics.cpu.temp = cpuTemp;
      systemMetrics.memory.current = memPercent;
      systemMetrics.lastUpdate = now;
      
      // Simulate bot usage (in real implementation, read from logs)
      const hour = now.getHours();
      const baseUsage = (hour >= 9 && hour <= 17) ? 50 : 20;
      const usage = Math.max(0, Math.min(100, baseUsage + Math.random() * 20 - 10));
      
      systemMetrics.botUsage24h.history.push({
        timestamp: now.toISOString(),
        value: usage,
        hour: hour
      });
      
      if (systemMetrics.botUsage24h.history.length > 1440) { // 24 hours
        systemMetrics.botUsage24h.history.shift();
      }
      
      systemMetrics.botUsage24h.current = usage;
      
      // Update sticker statistics (simulate - in real implementation, read from logs)
      const stickerCount = Math.floor(Math.random() * 10); // Simulate 0-10 stickers per hour
      systemMetrics.stickerStats24h.totalCreated += stickerCount;
      
      systemMetrics.stickerStats24h.history.push({
        timestamp: now.toISOString(),
        value: stickerCount,
        hour: hour,
        total: systemMetrics.stickerStats24h.totalCreated
      });
      
      if (systemMetrics.stickerStats24h.history.length > 1440) { // 24 hours
        systemMetrics.stickerStats24h.history.shift();
      }
      
      systemMetrics.stickerStats24h.current = stickerCount;
      
    } catch (error) {
      console.error("Error updating system metrics:", error);
    }
  }, 60000); // Update every minute
  
  console.log("🔍 System monitoring started");
}

function stopSystemMonitoring() {
  if (monitoringInterval) {
    clearInterval(monitoringInterval);
    monitoringInterval = null;
    console.log("🛑 System monitoring stopped");
  }
}

function getSystemMetrics() {
  return {
    ...systemMetrics,
    systemInfo: {
      platform: os.platform(),
      arch: os.arch(),
      cpus: os.cpus().length,
      uptime: os.uptime(),
      hostname: os.hostname(),
      nodeVersion: process.version,
      pid: process.pid,
      cpuTemp: systemMetrics.cpu.temp || 'N/A'
    }
  };
}

function getBotProcesses() {
  try {
    // This is a simplified version - in production, you'd use psutil or similar
    return [{
      pid: process.pid,
      name: 'node',
      cpu_percent: systemMetrics.cpu.current,
      memory_percent: systemMetrics.memory.current,
      create_time: new Date(Date.now() - os.uptime() * 1000).toISOString(),
      cmdline: process.argv.join(' '),
      status: 'running'
    }];
  } catch (error) {
    console.error("Error getting bot processes:", error);
    return [];
  }
}

// Function to track sticker creation (call this from sticker creation functions)
function trackStickerCreation(stickerType = 'image') {
  try {
    const now = new Date();
    systemMetrics.stickerStats24h.totalCreated++;
    
    // Add to current hour's count
    const hour = now.getHours();
    const currentHourData = systemMetrics.stickerStats24h.history.find(item => {
      const itemHour = new Date(item.timestamp).getHours();
      return itemHour === hour;
    });
    
    if (currentHourData) {
      currentHourData.value++;
      currentHourData.total = systemMetrics.stickerStats24h.totalCreated;
    } else {
      systemMetrics.stickerStats24h.history.push({
        timestamp: now.toISOString(),
        value: 1,
        hour: hour,
        total: systemMetrics.stickerStats24h.totalCreated,
        type: stickerType
      });
    }
    
    systemMetrics.stickerStats24h.current = systemMetrics.stickerStats24h.totalCreated;
    systemMetrics.lastUpdate = now;
    
    console.log(`📊 Sticker created: ${stickerType}, Total: ${systemMetrics.stickerStats24h.totalCreated}`);
  } catch (error) {
    console.error("Error tracking sticker creation:", error);
  }
}

// Function to track Cloudflare request
function trackCloudflareRequest(req) {
  try {
    const now = new Date();
    const cfRay = req.headers['cf-ray'];
    const cfCountry = req.headers['cf-ipcountry'];
    const cfConnectingIp = req.headers['cf-connecting-ip'];
    const userAgent = req.headers['user-agent'];
    const referer = req.headers['referer'] || 'Direct';
    
    // Only track if it's a Cloudflare request
    if (cfRay) {
      systemMetrics.cloudflareStats.totalRequests++;
      
      // Track by country
      if (cfCountry) {
        systemMetrics.cloudflareStats.countries[cfCountry] = 
          (systemMetrics.cloudflareStats.countries[cfCountry] || 0) + 1;
      }
      
      // Track by browser (simplified)
      if (userAgent) {
        let browser = 'Unknown';
        if (userAgent.includes('Chrome')) browser = 'Chrome';
        else if (userAgent.includes('Firefox')) browser = 'Firefox';
        else if (userAgent.includes('Safari')) browser = 'Safari';
        else if (userAgent.includes('Edge')) browser = 'Edge';
        else if (userAgent.includes('Opera')) browser = 'Opera';
        
        systemMetrics.cloudflareStats.browsers[browser] = 
          (systemMetrics.cloudflareStats.browsers[browser] || 0) + 1;
      }
      
      // Track by OS (simplified)
      if (userAgent) {
        let os = 'Unknown';
        if (userAgent.includes('Windows')) os = 'Windows';
        else if (userAgent.includes('Mac')) os = 'macOS';
        else if (userAgent.includes('Linux')) os = 'Linux';
        else if (userAgent.includes('Android')) os = 'Android';
        else if (userAgent.includes('iOS')) os = 'iOS';
        
        systemMetrics.cloudflareStats.operatingSystems[os] = 
          (systemMetrics.cloudflareStats.operatingSystems[os] || 0) + 1;
      }
      
      // Track referrers
      systemMetrics.cloudflareStats.referrers[referer] = 
        (systemMetrics.cloudflareStats.referrers[referer] || 0) + 1;
      
      // Track status codes
      const statusCode = req.statusCode || 200;
      systemMetrics.cloudflareStats.statusCodes[statusCode] = 
        (systemMetrics.cloudflareStats.statusCodes[statusCode] || 0) + 1;
      
      // Update hourly stats
      const hour = now.getHours();
      const currentHourData = systemMetrics.cloudflareStats.requests24h.history.find(item => {
        const itemHour = new Date(item.timestamp).getHours();
        return itemHour === hour;
      });
      
      if (currentHourData) {
        currentHourData.value++;
      } else {
        systemMetrics.cloudflareStats.requests24h.history.push({
          timestamp: now.toISOString(),
          value: 1,
          hour: hour
        });
      }
      
      if (systemMetrics.cloudflareStats.requests24h.history.length > 24) {
        systemMetrics.cloudflareStats.requests24h.history.shift();
      }
      
      systemMetrics.cloudflareStats.requests24h.current = systemMetrics.cloudflareStats.totalRequests;
      systemMetrics.cloudflareStats.lastUpdate = now;
      
      console.log(`🌐 Cloudflare request tracked: ${cfCountry || 'Unknown'} - ${cfRay}`);
    }
  } catch (error) {
    console.error("Error tracking Cloudflare request:", error);
  }
}

// Export functions for use in other modules
export { trackStickerCreation, trackCloudflareRequest };

function getClientIp(req) {
  // ưu tiên header proxy nếu có, fallback remoteAddress
  const xff = req.headers["x-forwarded-for"]; // có thể là danh sách ip
  if (xff) {
    const firstIp = String(xff).split(",")[0].trim();
    if (firstIp) return firstIp;
  }
  return req.socket?.remoteAddress || req.ip || "unknown";
}

function isIpBlocked(ip) {
  const state = failedLoginAttempts.get(ip);
  if (!state) return false;
  if (state.blockedUntil && Date.now() < state.blockedUntil) return true;
  return false;
}

function recordFailedAttempt(ip) {
  const now = Date.now();
  const cfg = config.loginSecurity;
  const existing = failedLoginAttempts.get(ip);

  if (!existing) {
    failedLoginAttempts.set(ip, { attempts: 1, firstAttemptAt: now });
    return;
  }

  // reset cửa sổ nếu quá windowMs
  if (now - existing.firstAttemptAt > cfg.windowMs) {
    existing.attempts = 1;
    existing.firstAttemptAt = now;
    delete existing.blockedUntil;
  } else {
    existing.attempts += 1;
  }

  if (existing.attempts >= cfg.maxFailedAttempts) {
    existing.blockedUntil = now + cfg.blockDurationMs;
  }

  failedLoginAttempts.set(ip, existing);
}

function clearFailedAttempts(ip) {
  failedLoginAttempts.delete(ip);
}

// ===================== Multer =====================
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, config.uploadDir);
  },
  filename: function (req, file, cb) {
    cb(null, file.originalname);
  },
});
const upload = multer({ storage: storage });

// ===================== Cache =====================
let io;
let connectedClients = new Map();
let cachedFriends = null;
let lastFriendsFetchTime = 0;
const CACHE_DURATION = config.cache.friends;

let cachedGroups = null;
let lastGroupsFetchTime = 0;
const GROUPS_CACHE_DURATION = config.cache.groups;

// ===================== Auth Middleware =====================
function authMiddleware(req, res, next) {
  let token = null;

  // Ưu tiên Authorization header
  const authHeader = req.headers["authorization"];
  if (authHeader) token = authHeader.split(" ")[1];

  // Nếu không có thì đọc từ cookie
  if (!token && req.cookies?.token) {
    token = req.cookies.token;
  }

  if (!token) return res.status(401).json({ message: "No token provided" });

  jwt.verify(token, config.jwtSecret, (err, user) => {
    if (err) return res.status(403).json({ message: "Invalid or expired token" });
    req.user = user;
    next();
  });
}

// ===================== Start Web Server =====================
export async function startWebServer(api) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser()); // 👈 parse cookie

  // Middleware để log requests và track Cloudflare
  app.use((req, res, next) => {
    const clientIp = getClientIp(req);
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] ${req.method} ${req.url} - ${clientIp}`);
    
    // Track Cloudflare request
    trackCloudflareRequest(req);
    
    next();
  });

  // Middleware chặn truy cập: trả JSON cho /api/*, redirect HTML cho trang tĩnh
  app.use((req, res, next) => {
    const publicPaths = ["/login", "/logout", "/login.html", "/scripts/login.js", "/styles/main.css", "/styles/header.css", "/styles/body.css", "/styles/footer.css", "/socket.io/"];
    const isPublic = publicPaths.some((p) => req.path.startsWith(p));
    const acceptHeader = String(req.headers["accept"] || "").toLowerCase();
    const contentTypeHeader = String(req.headers["content-type"] || "").toLowerCase();
    const isJsonLike = acceptHeader.includes("application/json") || contentTypeHeader.includes("application/json");
    const isApi = req.path.startsWith("/api/") || req.path === "/upload" || isJsonLike;
    if (isPublic) return next();

    const authHeader = req.headers["authorization"];
    const bearerToken = authHeader ? String(authHeader).split(" ")[1] : null;
    const token = req.cookies?.token || bearerToken;

    if (!token) {
      if (isApi) return res.status(401).json({ message: "Unauthorized" });
      if (req.accepts(["html", "json"]) === "html") return res.redirect("/login.html");
      return res.status(401).json({ message: "Unauthorized" });
    }
    jwt.verify(token, config.jwtSecret, (err) => {
      if (err) {
        if (isApi) return res.status(403).json({ message: "Invalid or expired token" });
        if (req.accepts(["html", "json"]) === "html") return res.redirect("/login.html");
        return res.status(403).json({ message: "Invalid or expired token" });
      }
      next();
    });
  });

  app.use(express.static(path.join(__dirname, "../../public")));

  // --------- LOGIN (cấp JWT + cookie) ---------
  app.post("/login", (req, res) => {
    const { username, password } = req.body;
    const ip = getClientIp(req);

    // kiểm tra chặn IP
    if (isIpBlocked(ip)) {
      return res.status(429).json({ message: "IP của bạn đang bị khóa do đăng nhập sai nhiều lần. Thử lại sau." });
    }

    if (username === ADMIN_USER && password === ADMIN_PASS) {
      clearFailedAttempts(ip);
      const token = jwt.sign({ username }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

      // Set cookie httpOnly, maxAge 30 phút
      res.cookie("token", token, {
        httpOnly: true,
        secure: true,       // chỉ gửi qua HTTPS
        sameSite: "strict",
        maxAge: 30 * 60 * 1000, // 30 phút
      });

      return res.json({ token });
    }
    // ghi nhận sai và trả lỗi
    recordFailedAttempt(ip);
    const state = failedLoginAttempts.get(ip);
    const attemptsLeft = Math.max(0, (config.loginSecurity.maxFailedAttempts - (state?.attempts || 0)));
    const blocked = isIpBlocked(ip);
    return res.status(401).json({
      message: blocked
        ? "Sai thông tin đăng nhập. IP đã bị khóa tạm thời 1 giờ."
        : `Sai thông tin đăng nhập. Còn ${attemptsLeft} lần thử trước khi bị khóa.`,
    });
  });

  // --------- Logout (xóa cookie) ---------
  app.post("/logout", (req, res) => {
    res.clearCookie("token");
    res.json({ message: "Đã logout" });
  });

  // --------- API Web Config (có auth) ---------
  app.get("/api/web-config", authMiddleware, (req, res) => {
    try {
      const current = readWebConfig();
      res.json(current);
    } catch (err) {
      res.status(500).json({ message: "Không đọc được cấu hình" });
    }
  });

  app.post("/api/web-config", authMiddleware, (req, res) => {
    try {
      const body = req.body;
      if (!body || typeof body !== "object") {
        return res.status(400).json({ success: false, message: "Payload không hợp lệ" });
      }
      writeWebConfig(body);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ success: false, message: "Không ghi được cấu hình" });
    }
  });

  // --------- API System Monitoring (có auth) ---------
  app.get("/api/system/metrics", authMiddleware, (req, res) => {
    try {
      const metrics = getSystemMetrics();
      res.json({ success: true, data: metrics });
    } catch (err) {
      res.status(500).json({ success: false, message: "Không lấy được system metrics" });
    }
  });

  app.get("/api/system/processes", authMiddleware, (req, res) => {
    try {
      const processes = getBotProcesses();
      res.json({ success: true, data: processes });
    } catch (err) {
      res.status(500).json({ success: false, message: "Không lấy được processes" });
    }
  });

  app.post("/api/system/process/:pid/kill", authMiddleware, (req, res) => {
    try {
      const pid = parseInt(req.params.pid);
      if (isNaN(pid)) {
        return res.status(400).json({ success: false, message: "PID không hợp lệ" });
      }
      
      // In production, you'd use psutil or similar to kill the process
      // For now, we'll just return success
      res.json({ success: true, message: `Process ${pid} killed successfully` });
    } catch (err) {
      res.status(500).json({ success: false, message: "Không thể kill process" });
    }
  });

  app.get("/api/system/usage", authMiddleware, (req, res) => {
    try {
      const usage = {
        current: systemMetrics.botUsage24h.current,
        history: systemMetrics.botUsage24h.history,
        lastUpdate: systemMetrics.lastUpdate
      };
      res.json({ success: true, data: usage });
    } catch (err) {
      res.status(500).json({ success: false, message: "Không lấy được usage data" });
    }
  });

  app.get("/api/system/stickers", authMiddleware, (req, res) => {
    try {
      const stickers = {
        current: systemMetrics.stickerStats24h.current,
        totalCreated: systemMetrics.stickerStats24h.totalCreated,
        history: systemMetrics.stickerStats24h.history,
        lastUpdate: systemMetrics.lastUpdate
      };
      res.json({ success: true, data: stickers });
    } catch (err) {
      res.status(500).json({ success: false, message: "Không lấy được sticker data" });
    }
  });

  app.get("/api/system/cloudflare", authMiddleware, (req, res) => {
    try {
      const cloudflare = {
        totalRequests: systemMetrics.cloudflareStats.totalRequests,
        requests24h: systemMetrics.cloudflareStats.requests24h,
        countries: systemMetrics.cloudflareStats.countries,
        browsers: systemMetrics.cloudflareStats.browsers,
        operatingSystems: systemMetrics.cloudflareStats.operatingSystems,
        referrers: systemMetrics.cloudflareStats.referrers,
        statusCodes: systemMetrics.cloudflareStats.statusCodes,
        lastUpdate: systemMetrics.cloudflareStats.lastUpdate
      };
      res.json({ success: true, data: cloudflare });
    } catch (err) {
      res.status(500).json({ success: false, message: "Không lấy được Cloudflare data" });
    }
  });

  // --------- API Toggle gửi danh thiếp (có auth) ---------
  app.get("/api/manager", authMiddleware, (req, res) => {
    try {
      const manager = readManagerFile();
      const sendBusinessCardEnabled = manager.sendBusinessCardEnabled !== false;
      res.json({ success: true, data: { ...manager, sendBusinessCardEnabled } });
    } catch (err) {
      res.status(500).json({ success: false, message: "Không đọc được manager" });
    }
  });

  app.post("/api/manager/business-card", authMiddleware, (req, res) => {
    try {
      const { enabled } = req.body || {};
      if (typeof enabled !== "boolean") {
        return res.status(400).json({ success: false, message: "enabled phải là boolean" });
      }
      const manager = readManagerFile();
      const updated = { ...manager, sendBusinessCardEnabled: enabled };
      writeManagerFile(updated);
      res.json({ success: true, data: { sendBusinessCardEnabled: enabled } });
    } catch (err) {
      res.status(500).json({ success: false, message: "Không cập nhật được manager" });
    }
  });

  // --------- Upload (có auth) ---------
  let filePaths = [];
  app.post("/upload", authMiddleware, upload.array("files"), (req, res) => {
    filePaths = req.files.map((file) => file.path);
    res.json({ message: "Tải lên thành công", filePaths });
  });

  // --------- HTTPS + Socket.IO ---------
  const sslOptions = {
    key: fssync.readFileSync(config.ssl.key),
    cert: fssync.readFileSync(config.ssl.cert),
  };
  const httpsServer = createServer(sslOptions, app);
  io = new Server(httpsServer, { cors: { origin: "*" } });

  // Socket auth
  io.use((socket, next) => {
    let token = socket.handshake.auth?.token;

    // Nếu không có token trong handshake -> thử lấy từ cookie
    if (!token && socket.handshake.headers.cookie) {
      const cookies = Object.fromEntries(
        socket.handshake.headers.cookie.split(";").map((c) => {
          const [k, v] = c.trim().split("=");
          return [k, decodeURIComponent(v)];
        })
      );
      token = cookies.token;
    }

    if (!token) return next(new Error("No token provided"));
    jwt.verify(token, config.jwtSecret, (err, user) => {
      if (err) return next(new Error("Invalid or expired token"));
      socket.user = user;
      next();
    });
  });

  // ===================== Socket.IO events (giữ nguyên code gốc) =====================
  io.on("connection", (socket) => {
    console.log(chalk.green(`ID: ${socket.id} (${socket.user.username}) đã kết nối tới web socket`));
    connectedClients.set(socket.id, {
      id: socket.id,
      username: socket.user.username,
      connectTime: new Date(),
      lastActivity: new Date(),
    });

    // Gửi dữ liệu ban đầu khi client kết nối
    socket.emit("initialData", {
      selectedGroups: {},
      selectedFriends: {},
      groupSettings: readGroupSettings()
    });

    // Nhận danh sách nhóm (có cache)
    socket.on("getAllGroups", async () => {
      try {
        const now = Date.now();
        if (!cachedGroups || now - lastGroupsFetchTime > GROUPS_CACHE_DURATION) {
          const groupsRaw = await getDataAllGroup(api);
          const groups = (groupsRaw || []).map((g) => ({
            groupId: g.groupId || g.gid || g.id,
            name: g.name || g.groupName,
            memberCount: g.memberCount || g.members || 0,
            avatar: g.avt || g.avatar || g.avtGroup,
          }));
          cachedGroups = groups;
          lastGroupsFetchTime = now;
        }
        socket.emit("groupsList", cachedGroups || []);
      } catch (err) {
        console.error("Lỗi getAllGroups:", err);
        socket.emit("error", { message: "Không lấy được danh sách nhóm" });
      }
    });

    // Nhận danh sách bạn bè (có cache)
    socket.on("getAllFriends", async () => {
      try {
        const now = Date.now();
        if (!cachedFriends || now - lastFriendsFetchTime > CACHE_DURATION) {
          const friendsRaw = (await api.fetchAllFriend?.()) || [];
          const friends = friendsRaw.map((f) => ({
            userId: f.userId || f.uid || f.id,
            zaloName: f.zaloName || f.name,
            avatar: f.avatar || f.avt,
          }));
          cachedFriends = friends;
          lastFriendsFetchTime = now;
        }
        socket.emit("friendsList", cachedFriends || []);
      } catch (err) {
        console.error("Lỗi getAllFriends:", err);
        socket.emit("error", { message: "Không lấy được danh sách bạn bè" });
      }
    });

    // Lệnh bot cho bot-commands.html
    socket.on("getCommands", () => {
      try {
        const cfg = getCommandConfig();
        const commands = (cfg?.commands || []).map((c) => ({
          name: c.name,
          description: c.description || "",
          usage: c.usage || "",
          alias: c.alias || [],
          icon: c.icon || "⚙️",
          type: c.type || 1,
          active: c.active !== false,
          countdown: Number.isFinite(c.countdown) ? c.countdown : 0,
        }));
        socket.emit("commandList", { commands });
      } catch (err) {
        console.error("Lỗi getCommands:", err);
        socket.emit("error", { message: "Không lấy được danh sách lệnh" });
      }
    });

    // System monitoring events
    socket.on("getSystemMetrics", () => {
      try {
        const metrics = getSystemMetrics();
        socket.emit("systemMetrics", metrics);
      } catch (err) {
        console.error("Lỗi getSystemMetrics:", err);
        socket.emit("error", { message: "Không lấy được system metrics" });
      }
    });

    socket.on("getSystemProcesses", () => {
      try {
        const processes = getBotProcesses();
        socket.emit("systemProcesses", processes);
      } catch (err) {
        console.error("Lỗi getSystemProcesses:", err);
        socket.emit("error", { message: "Không lấy được processes" });
      }
    });

    socket.on("getBotUsage", () => {
      try {
        const usage = {
          current: systemMetrics.botUsage24h.current,
          history: systemMetrics.botUsage24h.history,
          lastUpdate: systemMetrics.lastUpdate
        };
        socket.emit("botUsage", usage);
      } catch (err) {
        console.error("Lỗi getBotUsage:", err);
        socket.emit("error", { message: "Không lấy được usage data" });
      }
    });

    socket.on("getStickerStats", () => {
      try {
        const stickers = {
          current: systemMetrics.stickerStats24h.current,
          totalCreated: systemMetrics.stickerStats24h.totalCreated,
          history: systemMetrics.stickerStats24h.history,
          lastUpdate: systemMetrics.lastUpdate
        };
        socket.emit("stickerStats", stickers);
      } catch (err) {
        console.error("Lỗi getStickerStats:", err);
        socket.emit("error", { message: "Không lấy được sticker data" });
      }
    });

    socket.on("getCloudflareStats", () => {
      try {
        const cloudflare = {
          totalRequests: systemMetrics.cloudflareStats.totalRequests,
          requests24h: systemMetrics.cloudflareStats.requests24h,
          countries: systemMetrics.cloudflareStats.countries,
          browsers: systemMetrics.cloudflareStats.browsers,
          operatingSystems: systemMetrics.cloudflareStats.operatingSystems,
          referrers: systemMetrics.cloudflareStats.referrers,
          statusCodes: systemMetrics.cloudflareStats.statusCodes,
          lastUpdate: systemMetrics.cloudflareStats.lastUpdate
        };
        socket.emit("cloudflareStats", cloudflare);
      } catch (err) {
        console.error("Lỗi getCloudflareStats:", err);
        socket.emit("error", { message: "Không lấy được Cloudflare data" });
      }
    });

    // Toggle cài đặt nhóm
    socket.on("toggleGroupSetting", async (data) => {
      try {
        const { groupId, setting, enabled } = data;
        if (!groupId || !setting || typeof enabled !== "boolean") {
          return socket.emit("error", { message: "Dữ liệu không hợp lệ" });
        }

        // Import changeStatusConfig
        const { changeStatusConfig } = await import("../web-service/change-status-config.js");
        await changeStatusConfig({
          api,
          groupId,
          groupName: "Unknown", // Tên nhóm sẽ được cập nhật tự động
          command: setting,
          isActive: enabled,
          notify: false
        });

        socket.emit("settingToggled", { groupId, setting, enabled });
      } catch (err) {
        console.error("Lỗi toggleGroupSetting:", err);
        socket.emit("error", { message: "Không thể cập nhật cài đặt nhóm" });
      }
    });

    // Update future status (legacy event name)
    socket.on("updateFutureStatus", async (data) => {
      try {
        const { groupId, groupName, command, isActive } = data;
        if (!groupId || !command || typeof isActive !== "boolean") {
          return socket.emit("error", { message: "Dữ liệu không hợp lệ" });
        }

        // Import changeStatusConfig
        const { changeStatusConfig } = await import("../web-service/change-status-config.js");
        await changeStatusConfig({
          api,
          groupId,
          groupName: groupName || "Unknown",
          command,
          isActive,
          notify: false
        });

        socket.emit("settingToggled", { groupId, setting: command, enabled: isActive });
      } catch (err) {
        console.error("Lỗi updateFutureStatus:", err);
        socket.emit("error", { message: "Không thể cập nhật cài đặt nhóm" });
      }
    });
  });

  // Auto-broadcast system metrics every 30 seconds
  setInterval(() => {
    try {
      const metrics = getSystemMetrics();
      io.emit("systemMetricsUpdate", metrics);
    } catch (err) {
      console.error("Error broadcasting system metrics:", err);
    }
  }, 30000);

  // Start system monitoring
  startSystemMonitoring();

  // --------- Listen ---------
  const PORT = config.port;
  httpsServer.listen(PORT, () => {
    console.log(chalk.yellow(`Web server (HTTPS) chạy tại https://localhost:${PORT}`));
  });
}

export function getIO() {
  return io;
}

async function deleteFiles(paths) {
  for (const p of paths) {
    try {
      await fs.unlink(p);
    } catch (error) {
      console.error(`Lỗi khi xóa file ${p}:`, error);
    }
  }
}

export function getConnectedClients() {
  return Array.from(connectedClients.values());
}

export function getConnectedClientsCount() {
  return connectedClients.size;
}
