import { appContext } from "../context.js";
import { Zalo, ZaloApiError } from "../index.js";
import { encodeAES, handleZaloResponse, makeURL, request } from "../utils.js";

/**
 * Thêm thành viên vào nhóm
 * @param {string|string[]} userIds - ID hoặc mảng ID người dùng
 * @param {string} groupId - ID nhóm
 * @returns {Promise<Object>} Kết quả thêm thành viên
 */
export function addUsersToGroupFactory(api) {
  return async function addUsersToGroup(userIds, groupId) {
    if (!appContext.secretKey || !appContext.imei || !appContext.cookie || !appContext.userAgent)
      throw new ZaloApiError("Missing required app context fields");
    if (!userIds) throw new ZaloApiError("Missing userIds");
    if (!groupId) throw new ZaloApiError("Missing groupId");

    // Chuyển đổi thành mảng nếu cần
    const userIdArray = Array.isArray(userIds) ? userIds : [userIds];
    const userIdStrings = userIdArray.map(id => String(id));

    console.log(`➕ Adding ${userIdStrings.length} users to group ${groupId}`);

    try {
      const params = {
        imei: appContext.imei,
        grid: String(groupId),
        members: userIdStrings
      };

      const encryptedParams = encodeAES(appContext.secretKey, JSON.stringify(params));
      if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

      const url = makeURL(`${api.zpwServiceMap.group[0]}/api/group/addmember`, {
        zpw_ver: Zalo.API_VERSION,
        zpw_type: Zalo.API_TYPE,
        params: encryptedParams,
      });

      const response = await request(url, {
        method: "POST",
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ params: encryptedParams }),
      });

      const result = await handleZaloResponse(response);
      if (result.error) {
        throw new ZaloApiError(result.error.message, result.error.code);
      }

      console.log(`✅ Successfully added ${userIdStrings.length} users to group`);

      return {
        success: true,
        groupId: groupId,
        addedUsers: userIdStrings,
        data: result.data
      };

    } catch (error) {
      console.error(`❌ Failed to add users to group ${groupId}:`, error.message);
      throw error;
    }
  };
}

/**
 * Kick thành viên khỏi nhóm
 * @param {string|string[]} userIds - ID hoặc mảng ID người dùng
 * @param {string} groupId - ID nhóm
 * @returns {Promise<Object>} Kết quả kick thành viên
 */
export function kickUsersFromGroupFactory(api) {
  return async function kickUsersFromGroup(userIds, groupId) {
    if (!appContext.secretKey || !appContext.imei || !appContext.cookie || !appContext.userAgent)
      throw new ZaloApiError("Missing required app context fields");
    if (!userIds) throw new ZaloApiError("Missing userIds");
    if (!groupId) throw new ZaloApiError("Missing groupId");

    // Chuyển đổi thành mảng nếu cần
    const userIdArray = Array.isArray(userIds) ? userIds : [userIds];
    const userIdStrings = userIdArray.map(id => String(id));

    console.log(`🚫 Kicking ${userIdStrings.length} users from group ${groupId}`);

    try {
      const params = {
        imei: appContext.imei,
        grid: String(groupId),
        members: userIdStrings
      };

      const encryptedParams = encodeAES(appContext.secretKey, JSON.stringify(params));
      if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

      const url = makeURL(`${api.zpwServiceMap.group[0]}/api/group/kickout`, {
        zpw_ver: Zalo.API_VERSION,
        zpw_type: Zalo.API_TYPE,
        params: encryptedParams,
      });

      const response = await request(url, {
        method: "POST",
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ params: encryptedParams }),
      });

      const result = await handleZaloResponse(response);
      if (result.error) {
        throw new ZaloApiError(result.error.message, result.error.code);
      }

      console.log(`✅ Successfully kicked ${userIdStrings.length} users from group`);

      return {
        success: true,
        groupId: groupId,
        kickedUsers: userIdStrings,
        data: result.data
      };

    } catch (error) {
      console.error(`❌ Failed to kick users from group ${groupId}:`, error.message);
      throw error;
    }
  };
}

/**
 * Block thành viên trong nhóm
 * @param {string|string[]} userIds - ID hoặc mảng ID người dùng
 * @param {string} groupId - ID nhóm
 * @returns {Promise<Object>} Kết quả block thành viên
 */
export function blockUsersInGroupFactory(api) {
  return async function blockUsersInGroup(userIds, groupId) {
    if (!appContext.secretKey || !appContext.imei || !appContext.cookie || !appContext.userAgent)
      throw new ZaloApiError("Missing required app context fields");
    if (!userIds) throw new ZaloApiError("Missing userIds");
    if (!groupId) throw new ZaloApiError("Missing groupId");

    // Chuyển đổi thành mảng nếu cần
    const userIdArray = Array.isArray(userIds) ? userIds : [userIds];
    const userIdStrings = userIdArray.map(id => String(id));

    console.log(`🔒 Blocking ${userIdStrings.length} users in group ${groupId}`);

    try {
      const params = {
        imei: appContext.imei,
        grid: String(groupId),
        members: userIdStrings
      };

      const encryptedParams = encodeAES(appContext.secretKey, JSON.stringify(params));
      if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

      const url = makeURL(`${api.zpwServiceMap.group[0]}/api/group/block`, {
        zpw_ver: Zalo.API_VERSION,
        zpw_type: Zalo.API_TYPE,
        params: encryptedParams,
      });

      const response = await request(url, {
        method: "POST",
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ params: encryptedParams }),
      });

      const result = await handleZaloResponse(response);
      if (result.error) {
        throw new ZaloApiError(result.error.message, result.error.code);
      }

      console.log(`✅ Successfully blocked ${userIdStrings.length} users in group`);

      return {
        success: true,
        groupId: groupId,
        blockedUsers: userIdStrings,
        data: result.data
      };

    } catch (error) {
      console.error(`❌ Failed to block users in group ${groupId}:`, error.message);
      throw error;
    }
  };
}

/**
 * Unblock thành viên trong nhóm
 * @param {string|string[]} userIds - ID hoặc mảng ID người dùng
 * @param {string} groupId - ID nhóm
 * @returns {Promise<Object>} Kết quả unblock thành viên
 */
export function unblockUsersInGroupFactory(api) {
  return async function unblockUsersInGroup(userIds, groupId) {
    if (!appContext.secretKey || !appContext.imei || !appContext.cookie || !appContext.userAgent)
      throw new ZaloApiError("Missing required app context fields");
    if (!userIds) throw new ZaloApiError("Missing userIds");
    if (!groupId) throw new ZaloApiError("Missing groupId");

    // Chuyển đổi thành mảng nếu cần
    const userIdArray = Array.isArray(userIds) ? userIds : [userIds];
    const userIdStrings = userIdArray.map(id => String(id));

    console.log(`🔓 Unblocking ${userIdStrings.length} users in group ${groupId}`);

    try {
      const params = {
        imei: appContext.imei,
        grid: String(groupId),
        members: userIdStrings
      };

      const encryptedParams = encodeAES(appContext.secretKey, JSON.stringify(params));
      if (!encryptedParams) throw new ZaloApiError("Failed to encrypt params");

      const url = makeURL(`${api.zpwServiceMap.group[0]}/api/group/unblock`, {
        zpw_ver: Zalo.API_VERSION,
        zpw_type: Zalo.API_TYPE,
        params: encryptedParams,
      });

      const response = await request(url, {
        method: "POST",
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ params: encryptedParams }),
      });

      const result = await handleZaloResponse(response);
      if (result.error) {
        throw new ZaloApiError(result.error.message, result.error.code);
      }

      console.log(`✅ Successfully unblocked ${userIdStrings.length} users in group`);

      return {
        success: true,
        groupId: groupId,
        unblockedUsers: userIdStrings,
        data: result.data
      };

    } catch (error) {
      console.error(`❌ Failed to unblock users in group ${groupId}:`, error.message);
      throw error;
    }
  };
}
