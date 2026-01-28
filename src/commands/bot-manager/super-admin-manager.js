import { writeGroupSettings } from "../../utils/io-json.js";
import { sendMessageComplete, sendMessageInsufficientAuthority, sendMessageQuery, sendMessageWarning } from "../../service-dqt/chat-zalo/chat-style/chat-style.js";
import { getGlobalPrefix } from "../../service-dqt/service.js";
import { removeMention } from "../../utils/format-util.js";
import { isSuperAdmin } from "../../index.js";
import { MessageType } from "../../api-zalo/models/Message.js";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Xử lý lệnh addgroup để thêm Super Admin (Quản lý tối cao nhóm)
 */
export async function handleAddGroupCommand(api, message, groupSettings, isAdminLevelHighest) {
  const content = removeMention(message);
  const prefix = getGlobalPrefix();
  const threadId = message.threadId;

  if (!content.includes(`${prefix}addgroup`)) {
    return false;
  }

  // Kiểm tra xem có phải là nhóm không
  if (message.type !== MessageType.GroupMessage) {
    await sendMessageWarning(api, message, "Lệnh này chỉ có thể sử dụng trong nhóm!");
    return false;
  }

  // Chỉ Admin cấp cao mới được thêm Super Admin
  if (!isAdminLevelHighest) {
    const caption = "Chỉ có quản trị bot cấp cao mới được sử dụng lệnh này!";
    await sendMessageInsufficientAuthority(api, message, caption);
    return false;
  }

  await handleAddSuperAdmin(api, message, groupSettings);
  writeGroupSettings(groupSettings);
  return true;
}

/**
 * Xử lý lệnh add và remove cho Super Admin
 */
export async function handleSuperAdminCommands(api, message, groupSettings, isAdminLevelHighest, isSuperAdminUser) {
  const content = removeMention(message);
  const prefix = getGlobalPrefix();
  const threadId = message.threadId;

  if (!content.includes(`${prefix}add`) && !content.includes(`${prefix}remove`)) {
    return false;
  }

  // Kiểm tra xem có phải là nhóm không
  if (message.type !== MessageType.GroupMessage) {
    await sendMessageWarning(api, message, "Lệnh này chỉ có thể sử dụng trong nhóm!");
    return false;
  }

  let action = null;
  if (content.includes(`${prefix}add`)) action = "add";
  if (content.includes(`${prefix}remove`)) action = "remove";

  if (!action) return false;

  // Kiểm tra quyền: Admin cấp cao hoặc Super Admin
  if (!isAdminLevelHighest && !isSuperAdminUser) {
    const caption = "Chỉ có quản trị bot cấp cao hoặc quản lý tối cao nhóm mới được sử dụng lệnh này!";
    await sendMessageInsufficientAuthority(api, message, caption);
    return false;
  }

  await handleAddRemoveAdmin(api, message, groupSettings, action);
  writeGroupSettings(groupSettings);
  return true;
}

/**
 * Hiển thị danh sách Super Admin và Admin
 */
export async function handleListSuperAdmin(api, message, groupSettings) {
  const threadId = message.threadId;
  
  // Kiểm tra xem có phải là nhóm không
  if (message.type !== MessageType.GroupMessage) {
    await sendMessageWarning(api, message, "Lệnh này chỉ có thể sử dụng trong nhóm!");
    return;
  }
  
  let response = '';

  try {
    // Hiển thị danh sách Quản trị Cấp Cao của Bot
    const highLevelAdmins = JSON.parse(readFileSync(join(process.cwd(), 'assets', 'data', 'list_admin.json'), 'utf8'));
    const highLevelAdminInfo = await api.getUserInfo(highLevelAdmins);

    let highLevelAdminListTxt = '';
    let index = 1;

    if (highLevelAdminInfo.unchanged_profiles && Object.keys(highLevelAdminInfo.unchanged_profiles).length > 0) {
      highLevelAdminListTxt += Object.values(highLevelAdminInfo.unchanged_profiles)
        .map(user => `${index++}. ${user.zaloName} (Quản trị cấp cao)`)
        .join('\n');
    }

    if (highLevelAdminInfo.changed_profiles && Object.keys(highLevelAdminInfo.changed_profiles).length > 0) {
      if (highLevelAdminListTxt) highLevelAdminListTxt += '\n';
      highLevelAdminListTxt += Object.values(highLevelAdminInfo.changed_profiles)
        .map(user => `${index++}. ${user.zaloName} (Quản trị cấp cao)`)
        .join('\n');
    }

    if (highLevelAdminListTxt) {
      response += `Danh sách Quản trị Cấp Cao của Bot:\n${highLevelAdminListTxt}\n\n`;
    } else {
      response += "Không thể lấy thông tin Quản trị Cấp Cao của Bot.\n\n";
    }

    // Hiển thị danh sách Super Admin
    if (Object.keys(groupSettings[threadId].superAdminList || {}).length === 0) {
      response += "Không có quản lý tối cao nhóm nào được thiết lập.\n\n";
    } else {
      const superAdminIds = Object.keys(groupSettings[threadId].superAdminList);
      const superAdminInfo = await api.getUserInfo(superAdminIds);
      
      let superAdminListTxt = '';
      let index = 1;
      
      // Xử lý unchanged_profiles
      if (superAdminInfo.unchanged_profiles && Object.keys(superAdminInfo.unchanged_profiles).length > 0) {
        superAdminListTxt += Object.values(superAdminInfo.unchanged_profiles)
          .map(user => `${index++}. ${user.zaloName} (Quản lý tối cao)`)
          .join('\n');
      }
      
      // Xử lý changed_profiles
      if (superAdminInfo.changed_profiles && Object.keys(superAdminInfo.changed_profiles).length > 0) {
        if (superAdminListTxt) superAdminListTxt += '\n';
        superAdminListTxt += Object.values(superAdminInfo.changed_profiles)
          .map(user => `${index++}. ${user.zaloName} (Quản lý tối cao)`)
          .join('\n');
      }

      if (superAdminListTxt) {
        response += `Danh sách quản lý tối cao nhóm:\n${superAdminListTxt}\n\n`;
      } else {
        response += "Không thể lấy thông tin quản lý tối cao nhóm.\n\n";
      }
    }

    // Hiển thị danh sách Admin bình thường
    if (Object.keys(groupSettings[threadId].adminList || {}).length === 0) {
      response += "Không có quản trị viên nào được thiết lập cho nhóm này.";
    } else {
      const adminIds = Object.keys(groupSettings[threadId].adminList);
      const adminInfo = await api.getUserInfo(adminIds);
      
      let adminListTxt = '';
      let index = 1;
      
      // Xử lý unchanged_profiles
      if (adminInfo.unchanged_profiles && Object.keys(adminInfo.unchanged_profiles).length > 0) {
        adminListTxt += Object.values(adminInfo.unchanged_profiles)
          .map(user => `${index++}. ${user.zaloName}`)
          .join('\n');
      }
      
      // Xử lý changed_profiles
      if (adminInfo.changed_profiles && Object.keys(adminInfo.changed_profiles).length > 0) {
        if (adminListTxt) adminListTxt += '\n';
        adminListTxt += Object.values(adminInfo.changed_profiles)
          .map(user => `${index++}. ${user.zaloName}`)
          .join('\n');
      }

      if (adminListTxt) {
        response += `Danh sách quản trị viên của nhóm:\n${adminListTxt}`;
      } else {
        response += "Không thể lấy thông tin quản trị viên của nhóm.";
      }
    }

    await api.sendMessage(
      {
        msg: response
      },
      threadId,
      MessageType.GroupMessage
    );
  } catch (error) {
    console.error("Lỗi khi lấy danh sách admin:", error);
    await api.sendMessage(
      {
        msg: "❌ Đã xảy ra lỗi khi lấy danh sách admin. Vui lòng thử lại sau."
      },
      threadId,
      MessageType.GroupMessage
    );
  }
}

/**
 * Thêm Super Admin vào nhóm
 */
async function handleAddSuperAdmin(api, message, groupSettings) {
  const mentions = message.data.mentions;
  const threadId = message.threadId;

  if (!mentions || mentions.length === 0) {
    const caption = "Vui lòng tag người muốn thêm làm quản lý tối cao nhóm!";
    await sendMessageQuery(api, message, caption);
    return;
  }

  // Lấy danh sách thành viên nhóm để kiểm tra
  let groupMembers = [];
  try {
    const groupInfo = await api.getGroupInfo(threadId);
    groupMembers = groupInfo.members || [];
  } catch (error) {
    console.error("Lỗi khi lấy thông tin nhóm:", error);
    await sendMessageWarning(api, message, "Không thể lấy thông tin thành viên nhóm. Vui lòng thử lại sau.");
    return;
  }

  for (const mention of mentions) {
    const targetId = mention.uid;
    const targetName = message.data.content.substring(mention.pos, mention.pos + mention.len).replace("@", "");

    // Kiểm tra xem người được tag có phải là thành viên của nhóm này không
    const isGroupMember = groupMembers.some(member => member.userId === targetId);
    
    if (!isGroupMember) {
      await sendMessageWarning(api, message, `${targetName} không phải là thành viên của nhóm này. Chỉ có thể thêm thành viên trong nhóm làm quản lý tối cao.`);
      continue;
    }

    // Khởi tạo superAdminList nếu chưa có
    if (!groupSettings[threadId]["superAdminList"]) {
      groupSettings[threadId]["superAdminList"] = {};
    }

    if (!groupSettings[threadId]["superAdminList"][targetId]) {
      groupSettings[threadId]["superAdminList"][targetId] = targetName;
      await sendMessageComplete(api, message, `Đã thêm ${targetName} vào danh sách quản lý tối cao nhóm.`);
    } else {
      await sendMessageWarning(api, message, `${targetName} đã có trong danh sách quản lý tối cao nhóm.`);
    }
  }
}

/**
 * Thêm/xóa Admin bình thường (có thể được Super Admin thực hiện)
 */
async function handleAddRemoveAdmin(api, message, groupSettings, action) {
  const mentions = message.data.mentions;
  const threadId = message.threadId;

  if (!mentions || mentions.length === 0) {
    const caption = `Vui lòng tag người muốn ${action === "add" ? "thêm" : "xóa"} khỏi danh sách quản trị!`;
    await sendMessageQuery(api, message, caption);
    return;
  }

  // Kiểm tra xem nhóm này có quản lý tối cao không (chỉ áp dụng cho lệnh add)
  if (action === "add") {
    const hasSuperAdmin = groupSettings[threadId]["superAdminList"] && 
                         Object.keys(groupSettings[threadId]["superAdminList"]).length > 0;
    
    if (!hasSuperAdmin) {
      await sendMessageWarning(api, message, "Nhóm này chưa có quản lý tối cao. Vui lòng thêm quản lý tối cao trước khi thêm admin bình thường.");
      return;
    }
  }

  // Lấy danh sách thành viên nhóm để kiểm tra (chỉ cho lệnh add)
  let groupMembers = [];
  if (action === "add") {
    try {
      const groupInfo = await api.getGroupInfo(threadId);
      groupMembers = groupInfo.members || [];
    } catch (error) {
      console.error("Lỗi khi lấy thông tin nhóm:", error);
      await sendMessageWarning(api, message, "Không thể lấy thông tin thành viên nhóm. Vui lòng thử lại sau.");
      return;
    }
  }

  // Khởi tạo adminList nếu chưa có
  if (!groupSettings[threadId]["adminList"]) {
    groupSettings[threadId]["adminList"] = {};
  }

  for (const mention of mentions) {
    const targetId = mention.uid;
    const targetName = message.data.content.substring(mention.pos, mention.pos + mention.len).replace("@", "");

    // Kiểm tra thành viên nhóm (chỉ cho lệnh add)
    if (action === "add") {
      const isGroupMember = groupMembers.some(member => member.userId === targetId);
      
      if (!isGroupMember) {
        await sendMessageWarning(api, message, `${targetName} không phải là thành viên của nhóm này. Chỉ có thể thêm thành viên trong nhóm làm admin.`);
        continue;
      }
    }

    switch (action) {
      case "add":
        if (!groupSettings[threadId]["adminList"][targetId]) {
          groupSettings[threadId]["adminList"][targetId] = targetName;
          await sendMessageComplete(api, message, `Đã thêm ${targetName} vào danh sách quản trị bot của nhóm này.`);
        } else {
          await sendMessageWarning(api, message, `${targetName} đã có trong danh sách quản trị bot của nhóm này.`);
        }
        break;
      case "remove":
        if (groupSettings[threadId]["adminList"][targetId]) {
          delete groupSettings[threadId]["adminList"][targetId];
          await sendMessageComplete(api, message, `Đã xóa ${targetName} khỏi danh sách quản trị bot của nhóm này.`);
        } else {
          await sendMessageWarning(api, message, `${targetName} không có trong danh sách quản trị bot của nhóm này.`);
        }
        break;
    }
  }
}

