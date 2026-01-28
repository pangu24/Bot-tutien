import crypto from "crypto";
import fs from "fs";
import path from "path";

const R2_CONFIG = {
  accessKeyId: process.env.R2_ACCESS_KEY_ID,
  secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  bucket: process.env.R2_BUCKET,
  endpoint: process.env.R2_ENDPOINT,
  publicBaseUrl: process.env.R2_PUBLIC_BASE_URL,
  keyPrefix: process.env.R2_KEY_PREFIX || "stickers/",
  region: process.env.R2_REGION || "auto",
  cooldownAfterFailures: Number(process.env.R2_FAILURE_COOLDOWN_MS || 300000),
  maxConsecutiveFailures: Number(process.env.R2_MAX_FAILURES || 3)
};

const failureState = {
  consecutiveFailures: 0,
  cooldownUntil: 0
};

function isConfigured() {
  return Boolean(
    R2_CONFIG.accessKeyId &&
      R2_CONFIG.secretAccessKey &&
      R2_CONFIG.bucket &&
      R2_CONFIG.endpoint
  );
}

export function canAttemptR2Upload() {
  if (!isConfigured()) return false;
  if (Date.now() < failureState.cooldownUntil) return false;
  return true;
}

function recordFailure() {
  failureState.consecutiveFailures += 1;
  if (failureState.consecutiveFailures >= R2_CONFIG.maxConsecutiveFailures) {
    failureState.cooldownUntil = Date.now() + R2_CONFIG.cooldownAfterFailures;
    failureState.consecutiveFailures = 0;
  }
}

function recordSuccess() {
  failureState.consecutiveFailures = 0;
  failureState.cooldownUntil = 0;
}

function getSignatureKey(key, dateStamp, regionName, serviceName) {
  const kDate = crypto
    .createHmac("sha256", `AWS4${key}`)
    .update(dateStamp)
    .digest();
  const kRegion = crypto
    .createHmac("sha256", kDate)
    .update(regionName)
    .digest();
  const kService = crypto
    .createHmac("sha256", kRegion)
    .update(serviceName)
    .digest();
  const kSigning = crypto
    .createHmac("sha256", kService)
    .update("aws4_request")
    .digest();
  return kSigning;
}

function buildObjectKey(filePath) {
  const ext = path.extname(filePath) || ".webp";
  const safePrefix = R2_CONFIG.keyPrefix.endsWith("/")
    ? R2_CONFIG.keyPrefix
    : `${R2_CONFIG.keyPrefix}/`;
  const uniqueSegment = crypto.randomUUID();
  return `${safePrefix}${Date.now()}-${uniqueSegment}${ext}`;
}

function normalizeHttpsBaseUrl(rawUrl) {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, "https://");
  }

  return `https://${trimmed}`;
}

function resolvePublicUrl(objectKey) {
  if (R2_CONFIG.publicBaseUrl) {
    const base = normalizeHttpsBaseUrl(R2_CONFIG.publicBaseUrl);
    if (base) {
      return `${base.replace(/\/$/, "")}/${encodeURI(objectKey)}`;
    }
  }

  const endpoint = normalizeHttpsBaseUrl(R2_CONFIG.endpoint) || "";
  return `${endpoint.replace(/\/$/, "")}/${R2_CONFIG.bucket}/${encodeURI(objectKey)}`;
}

export async function uploadStickerToR2(filePath) {
  if (!canAttemptR2Upload()) {
    return {
      success: false,
      skipped: true,
      reason: failureState.cooldownUntil > Date.now() ? "cooldown" : "missing-config"
    };
  }

  if (!fs.existsSync(filePath)) {
    return { success: false, error: "File không tồn tại" };
  }

  const normalizedEndpoint = normalizeHttpsBaseUrl(R2_CONFIG.endpoint);

  if (!normalizedEndpoint) {
    console.error("⚠️ Endpoint R2 bị bỏ trống hoặc không hợp lệ. Bỏ qua upload.");
    return {
      success: false,
      skipped: true,
      reason: "invalid-endpoint"
    };
  }

  let url;
  try {
    url = new URL(normalizedEndpoint);
  } catch (parseError) {
    console.error(
      `⚠️ Endpoint R2 cấu hình sai: "${R2_CONFIG.endpoint}" (${parseError.message}). Bỏ qua upload.`
    );
    return {
      success: false,
      skipped: true,
      reason: "invalid-endpoint"
    };
  }

  try {
    const fileBuffer = await fs.promises.readFile(filePath);
    const objectKey = buildObjectKey(filePath);

    const normalizedEndpoint = normalizeHttpsBaseUrl(R2_CONFIG.endpoint);
    let endpointUrl;

    try {
      endpointUrl = new URL(normalizedEndpoint);
    } catch (error) {
      console.error("Cấu hình R2 endpoint không hợp lệ:", R2_CONFIG.endpoint, error);
      return {
        success: false,
        skipped: true,
        reason: "invalid-endpoint",
        error: "Endpoint R2 không hợp lệ"
      };
    }

    const host = endpointUrl.host;
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "").slice(0, 15) + "Z";
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = crypto.createHash("sha256").update(fileBuffer).digest("hex");

    const canonicalUri = `/${R2_CONFIG.bucket}/${objectKey}`;
    const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
    const canonicalRequest = [
      "PUT",
      canonicalUri,
      "",
      canonicalHeaders,
      signedHeaders,
      payloadHash
    ].join("\n");

    const credentialScope = `${dateStamp}/${R2_CONFIG.region}/s3/aws4_request`;
    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      crypto.createHash("sha256").update(canonicalRequest).digest("hex")
    ].join("\n");

    const signingKey = getSignatureKey(
      R2_CONFIG.secretAccessKey,
      dateStamp,
      R2_CONFIG.region,
      "s3"
    );

    const signature = crypto.createHmac("sha256", signingKey).update(stringToSign).digest("hex");

    const authorizationHeader =
      `AWS4-HMAC-SHA256 Credential=${R2_CONFIG.accessKeyId}/${credentialScope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const requestUrl = `${endpointUrl.toString().replace(/\/$/, "")}/${R2_CONFIG.bucket}/${encodeURI(objectKey)}`;

    const response = await fetch(requestUrl, {
      method: "PUT",
      headers: {
        "Content-Type": "image/webp",
        "x-amz-content-sha256": payloadHash,
        "x-amz-date": amzDate,
        Authorization: authorizationHeader
      },
      body: fileBuffer
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      recordFailure();
      return {
        success: false,
        error: `R2 trả về trạng thái ${response.status}: ${text}`.trim()
      };
    }

    recordSuccess();

    return {
      success: true,
      url: resolvePublicUrl(objectKey),
      key: objectKey
    };
  } catch (error) {
    recordFailure();
    return {
      success: false,
      error: error.message
    };
  }
}

