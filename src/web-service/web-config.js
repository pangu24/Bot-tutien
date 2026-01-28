// web-config.js
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default {
  port: process.env.PORT || 2452,
  jwtSecret: process.env.JWT_SECRET || "SECRET_KEY_DEMO",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "30m",
  ssl: {
    key: path.join(__dirname, "../../certs/key.pem"),   // đường dẫn tới SSL private key
    cert: path.join(__dirname, "../../certs/cert.pem"), // đường dẫn tới SSL certificate
  },
  uploadDir: path.join(__dirname, "../../assets/resources/"),
  cache: {
    friends: 10_000, // ms
    groups: 10_000,
  },
  loginSecurity: {
      maxFailedAttempts: parseInt(process.env.LOGIN_MAX_FAILED || '5', 10),
    blockDurationMs: parseInt(process.env.LOGIN_BLOCK_MS || String(60 * 60 * 1000), 10), // 1 giờ
    windowMs: parseInt(process.env.LOGIN_WINDOW_MS || String(15 * 60 * 1000), 10), // 15 phút tính số lần sai
  },
};
