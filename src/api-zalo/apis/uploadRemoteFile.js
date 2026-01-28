import { appContext } from "../context.js";
import { Zalo, ZaloApiError } from "../index.js";
import { MessageType } from "../models/Message.js";
import { encodeAES, handleZaloResponse, makeURL, request } from "../utils.js";

/**
 * Upload file từ URL (Remote File Upload)
 * @param {string} fileUrl - URL của file
 * @param {string} threadId - ID thread
 * @param {MessageType} type - Loại tin nhắn
 * @param {string} fileName - Tên file (optional)
 * @param {number} fileSize - Kích thước file (optional)
 * @param {string} extension - Phần mở rộng file (optional)
 * @returns {Promise<Object>} Kết quả upload
 */
export function uploadRemoteFileFactory(api) {
  return async function uploadRemoteFile(fileUrl, threadId, type = MessageType.DirectMessage, fileName = "default", fileSize = null, extension = "vrxx") {
    if (!appContext.secretKey || !appContext.imei || !appContext.cookie || !appContext.userAgent)
      throw new ZaloApiError("Missing required app context fields");
    if (!fileUrl) throw new ZaloApiError("Missing fileUrl");
    if (!threadId) throw new ZaloApiError("Missing threadId");

    const isGroupMessage = type === MessageType.GroupMessage;

    console.log(`🌐 Uploading remote file: ${fileUrl}`);

    try {
      // Lấy thông tin file từ URL
      const response = await fetch(fileUrl, { method: 'HEAD' });
      if (!response.ok) {
        throw new ZaloApiError(`Failed to fetch file info from URL: ${response.statusText}`);
      }

      const actualFileSize = fileSize || parseInt(response.headers.get('content-length') || '0');
      const actualFileName = fileName === "default" ? 
        fileUrl.split('/').pop() || `file_${Date.now()}.${extension}` : 
        fileName;

      const params = {
        imei: appContext.imei,
        clientId: Date.now().toString(),
        fileName: actualFileName,
        totalSize: actualFileSize,
        fileUrl: fileUrl,
        extension: extension,
        ttl: 0,
        zsource: 704,
        msgType: 5,
        msgInfo: JSON.stringify({
          fileUrl: fileUrl,
          fileName: actualFileName,
          fileSize: actualFileSize,
          extension: extension,
          properties: {
            color: -1,
            size: -1,
            type: 1003,
            subType: 0,
            ext: {
              sSrcType: -1,
              sSrcStr: "",
              msg_warning_type: 0
            }
          }
        })
      };

      if (isGroupMessage) {
        params.grid = threadId;
        params.visibility = 0;
      } else {
        params.toId = threadId;
      }

      const encryptedParams = encodeAES(appContext.secretKey, JSON.stringify(params));
      if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

      const url = makeURL(`${api.zpwServiceMap.file[0]}/api/${isGroupMessage ? "group" : "message"}/forward`, {
        zpw_ver: Zalo.API_VERSION,
        zpw_type: Zalo.API_TYPE,
        nretry: 0,
        params: encryptedParams,
      });

      const uploadResponse = await request(url, {
        method: "POST",
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ params: encryptedParams }),
      });

      const result = await handleZaloResponse(uploadResponse);
      if (result.error) {
        throw new ZaloApiError(result.error.message, result.error.code);
      }

      console.log(`✅ Successfully uploaded remote file: ${actualFileName}`);

      return {
        success: true,
        fileName: actualFileName,
        fileSize: actualFileSize,
        fileUrl: fileUrl,
        messageId: result.data?.messageId || Date.now(),
        data: result.data
      };

    } catch (error) {
      console.error(`❌ Failed to upload remote file ${fileUrl}:`, error.message);
      throw error;
    }
  };
}

/**
 * Upload video từ URL (Remote Video Upload)
 * @param {string} videoUrl - URL của video
 * @param {string} thumbnailUrl - URL của thumbnail
 * @param {number} duration - Thời lượng video (ms)
 * @param {string} threadId - ID thread
 * @param {MessageType} type - Loại tin nhắn
 * @param {number} width - Chiều rộng video (optional)
 * @param {number} height - Chiều cao video (optional)
 * @param {string} message - Tin nhắn kèm theo (optional)
 * @returns {Promise<Object>} Kết quả upload
 */
export function uploadRemoteVideoFactory(api) {
  return async function uploadRemoteVideo(videoUrl, thumbnailUrl, duration, threadId, type = MessageType.DirectMessage, width = 1280, height = 720, message = null) {
    if (!appContext.secretKey || !appContext.imei || !appContext.cookie || !appContext.userAgent)
      throw new ZaloApiError("Missing required app context fields");
    if (!videoUrl) throw new ZaloApiError("Missing videoUrl");
    if (!thumbnailUrl) throw new ZaloApiError("Missing thumbnailUrl");
    if (!duration) throw new ZaloApiError("Missing duration");
    if (!threadId) throw new ZaloApiError("Missing threadId");

    const isGroupMessage = type === MessageType.GroupMessage;

    console.log(`🎬 Uploading remote video: ${videoUrl}`);

    try {
      // Lấy thông tin video từ URL
      const response = await fetch(videoUrl, { method: 'HEAD' });
      if (!response.ok) {
        throw new ZaloApiError(`Failed to fetch video info from URL: ${response.statusText}`);
      }

      const fileSize = parseInt(response.headers.get('content-length') || '0');

      const params = {
        imei: appContext.imei,
        clientId: Date.now().toString(),
        ttl: 0,
        zsource: 704,
        msgType: 5,
        msgInfo: JSON.stringify({
          videoUrl: videoUrl,
          thumbUrl: thumbnailUrl,
          duration: parseInt(duration),
          width: parseInt(width),
          height: parseInt(height),
          fileSize: fileSize,
          properties: {
            color: -1,
            size: -1,
            type: 1003,
            subType: 0,
            ext: {
              sSrcType: -1,
              sSrcStr: "",
              msg_warning_type: 0
            }
          },
          title: message || ""
        })
      };

      if (isGroupMessage) {
        params.grid = threadId;
        params.visibility = 0;
      } else {
        params.toId = threadId;
      }

      const encryptedParams = encodeAES(appContext.secretKey, JSON.stringify(params));
      if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

      const url = makeURL(`${api.zpwServiceMap.file[0]}/api/${isGroupMessage ? "group" : "message"}/forward`, {
        zpw_ver: Zalo.API_VERSION,
        zpw_type: Zalo.API_TYPE,
        nretry: 0,
        params: encryptedParams,
      });

      const uploadResponse = await request(url, {
        method: "POST",
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ params: encryptedParams }),
      });

      const result = await handleZaloResponse(uploadResponse);
      if (result.error) {
        throw new ZaloApiError(result.error.message, result.error.code);
      }

      console.log(`✅ Successfully uploaded remote video: ${videoUrl}`);

      return {
        success: true,
        videoUrl: videoUrl,
        thumbnailUrl: thumbnailUrl,
        duration: duration,
        width: width,
        height: height,
        fileSize: fileSize,
        messageId: result.data?.messageId || Date.now(),
        data: result.data
      };

    } catch (error) {
      console.error(`❌ Failed to upload remote video ${videoUrl}:`, error.message);
      throw error;
    }
  };
}

/**
 * Upload voice từ URL (Remote Voice Upload)
 * @param {string} voiceUrl - URL của voice
 * @param {string} threadId - ID thread
 * @param {MessageType} type - Loại tin nhắn
 * @param {number} fileSize - Kích thước file (optional)
 * @returns {Promise<Object>} Kết quả upload
 */
export function uploadRemoteVoiceFactory(api) {
  return async function uploadRemoteVoice(voiceUrl, threadId, type = MessageType.DirectMessage, fileSize = null) {
    if (!appContext.secretKey || !appContext.imei || !appContext.cookie || !appContext.userAgent)
      throw new ZaloApiError("Missing required app context fields");
    if (!voiceUrl) throw new ZaloApiError("Missing voiceUrl");
    if (!threadId) throw new ZaloApiError("Missing threadId");

    const isGroupMessage = type === MessageType.GroupMessage;

    console.log(`🎵 Uploading remote voice: ${voiceUrl}`);

    try {
      // Lấy thông tin voice từ URL
      const response = await fetch(voiceUrl, { method: 'HEAD' });
      if (!response.ok) {
        throw new ZaloApiError(`Failed to fetch voice info from URL: ${response.statusText}`);
      }

      const actualFileSize = fileSize || parseInt(response.headers.get('content-length') || '0');

      const params = {
        imei: appContext.imei,
        clientId: Date.now().toString(),
        ttl: 0,
        zsource: -1,
        msgType: 3,
        msgInfo: JSON.stringify({
          voiceUrl: voiceUrl,
          m4aUrl: voiceUrl,
          fileSize: actualFileSize
        })
      };

      if (isGroupMessage) {
        params.grid = threadId;
        params.visibility = 0;
      } else {
        params.toId = threadId;
      }

      const encryptedParams = encodeAES(appContext.secretKey, JSON.stringify(params));
      if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

      const url = makeURL(`${api.zpwServiceMap.file[0]}/api/${isGroupMessage ? "group" : "message"}/forward`, {
        zpw_ver: Zalo.API_VERSION,
        zpw_type: Zalo.API_TYPE,
        nretry: 0,
        params: encryptedParams,
      });

      const uploadResponse = await request(url, {
        method: "POST",
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ params: encryptedParams }),
      });

      const result = await handleZaloResponse(uploadResponse);
      if (result.error) {
        throw new ZaloApiError(result.error.message, result.error.code);
      }

      console.log(`✅ Successfully uploaded remote voice: ${voiceUrl}`);

      return {
        success: true,
        voiceUrl: voiceUrl,
        fileSize: actualFileSize,
        messageId: result.data?.messageId || Date.now(),
        data: result.data
      };

    } catch (error) {
      console.error(`❌ Failed to upload remote voice ${voiceUrl}:`, error.message);
      throw error;
    }
  };
}
