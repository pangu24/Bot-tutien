import { MessageMention, MessageType } from "zlbotdqt";
import { getBotId } from "../../index.js";
import { sendMessageStateQuote } from "../chat-zalo/chat-style/chat-style.js";
import { createBlockSpamLinkImage } from "../../utils/canvas/event-image.js";
import { clearImagePath } from "../../utils/canvas/index.js";
import { getGroupInfoData } from "../info-service/group-info.js";
import { getUserInfoData } from "../info-service/user-info.js";
import { isInWhiteList } from "./white-list.js";
import { removeMention } from "../../utils/format-util.js";
import { getAntiState } from "./index.js";
import { scanQRCode } from "../utilities/qr-scan.js";

// Danh sách domain được phép (whitelist)
const ALLOWED_DOMAINS = [
  // YouTube
  'youtube.com',
  'youtu.be',
  'm.youtube.com',
  'www.youtube.com',
  'music.youtube.com',
  'gaming.youtube.com',
  
  // TikTok
  'tiktok.com',
  'www.tiktok.com',
  'vm.tiktok.com',
  'vt.tiktok.com',
  
  // Google Services
  'drive.google.com',
  'docs.google.com',
  'sheets.google.com',
  'slides.google.com',
  'forms.gle',
  'docs.googleusercontent.com',
  
  // GitHub
  'github.com',
  'www.github.com',
  'raw.githubusercontent.com',
  
  // Pastebin services
  'pastebin.com',
  'www.pastebin.com',
  'hastebin.com',
  'www.hastebin.com',
  
  // Image hosting
  'imgur.com',
  'www.imgur.com',
  'i.imgur.com',
  
  // Other useful services
  'stackoverflow.com',
  'www.stackoverflow.com',
  'reddit.com',
  'www.reddit.com'
];

// Hàm kiểm tra domain có được phép không
function isDomainAllowed(url) {
  try {
    // Thêm protocol nếu chưa có
    const fullUrl = url.startsWith('http') ? url : 'https://' + url;
    const urlObj = new URL(fullUrl);
    const hostname = urlObj.hostname.toLowerCase();
    
    // Kiểm tra từng domain trong whitelist
    for (const domain of ALLOWED_DOMAINS) {
      const domainLower = domain.toLowerCase();
      
      // Kiểm tra exact match
      if (hostname === domainLower) {
        return true;
      }
      
      // Kiểm tra subdomain (ví dụ: music.youtube.com)
      if (hostname.endsWith('.' + domainLower)) {
        return true;
      }
    }
    
    return false;
  } catch (error) {
    console.log(`❌ Lỗi parse URL: ${url} - ${error.message}`);
    return false;
  }
}

async function loadLinkRegex() {
  try {
    const antiState = getAntiState();
    if (!antiState.data.linkRegex) {
      // Regex cập nhật để bỏ qua các domain được phép
      const allowedDomainsRegex = ALLOWED_DOMAINS.map(domain => domain.replace(/\./g, '\\.')).join('|');
      antiState.data.linkRegex =
        `(?:https?:\\/\\/|www\\.)(?!(?:${allowedDomainsRegex}))\\S+|(?<!\\w)[a-zA-Z0-9-]+[.,](?!(?:${allowedDomainsRegex}))(?:com|net|org|vn|info|biz|io|xyz|me|tv|online|store|club|site|app|blog|dev|tech|cloud|game|shop|click|space|asia|fun|tokyo|xyz|website)(?:\\/\\S*)?(?!\\w)`;
    }
    return new RegExp(antiState.data.linkRegex, "gi");
  } catch (error) {
    console.error("Lỗi khi đọc regex link:", error);
    return null;
  }
}

const linkRegex = await loadLinkRegex();

let linkSendCount = {}; // Đếm số link đã gửi của mỗi người dùng
let linkSendTime = {}; // Thời gian gửi link của mỗi người dùng

function checkLink(content) {
  if (!content || typeof content !== 'string') {
    return false;
  }

  // Kiểm tra bằng cách extract URL và so sánh với whitelist
  const urlRegex = /(?:https?:\/\/|www\.)[^\s]+/gi;
  const urls = content.match(urlRegex);
  
  if (urls && urls.length > 0) {
    let hasAllowedLink = false;
    let hasBlockedLink = false;
    
    for (const url of urls) {
      // Sử dụng hàm helper để kiểm tra domain
      if (isDomainAllowed(url)) {
        hasAllowedLink = true;
        console.log(`✅ Link được phép: ${url}`);
      } else {
        hasBlockedLink = true;
        console.log(`❌ Link bị cấm: ${url}`);
      }
    }
    
    // Nếu có ít nhất 1 link được phép và không có link bị cấm, không chặn
    if (hasAllowedLink && !hasBlockedLink) {
      console.log(`✅ Tin nhắn được phép (chỉ có link whitelist)`);
      return false;
    }
    
    // Nếu có link bị cấm, chặn tin nhắn
    if (hasBlockedLink) {
      console.log(`❌ Tin nhắn bị chặn (có link không được phép)`);
      return true;
    }
    
    // Nếu chỉ có link được phép, không chặn
    console.log(`✅ Tin nhắn được phép (chỉ có link whitelist)`);
    return false;
  }
  
  // Kiểm tra bằng regex nếu không có URL rõ ràng (fallback)
  if (linkRegex) {
    const hasBlockedLink = linkRegex.test(content);
    if (hasBlockedLink) {
      console.log(`❌ Tin nhắn bị chặn (regex phát hiện link)`);
    }
    return hasBlockedLink;
  }
  
  return false;
}

export async function antiLink(
  api,
  message,
  isAdminBox,
  groupSettings,
  botIsAdminBox,
  isSelf
) {
  const senderId = message.data.uidFrom;
  const senderName = message.data.dName;
  const threadId = message.threadId;

  if (
    isSelf ||
    isAdminBox ||
    !botIsAdminBox ||
    !groupSettings[threadId]?.removeLinks
  )
    return false;

  // Kiểm tra và xử lý tin nhắn chứa link
  await handleLinkMessage(
    api,
    message,
    groupSettings,
    isAdminBox,
    threadId,
    senderId,
    senderName
  );
}

// Export danh sách domain được phép
export function getAllowedDomains() {
  return [...ALLOWED_DOMAINS];
}

// Hàm debug để kiểm tra link
export function debugLinkCheck(url) {
  const isAllowed = isDomainAllowed(url);
  const regexTest = linkRegex ? linkRegex.test(url) : false;
  
  console.log(`🔍 Debug Link Check:`);
  console.log(`   URL: ${url}`);
  console.log(`   Is Allowed: ${isAllowed}`);
  console.log(`   Regex Test: ${regexTest}`);
  console.log(`   Final Result: ${!isAllowed && regexTest}`);
  
  return {
    url,
    isAllowed,
    regexTest,
    willBeBlocked: !isAllowed && regexTest
  };
}

// Export hàm kiểm tra domain
export { isDomainAllowed };

export async function handleAntiLinkCommand(
  api,
  message,
  groupSettings
) {
  const threadId = message.threadId;
  let isChangeSetting = false;
  const content = removeMention(message);
  const status = content.split(" ")[1]?.toLowerCase();
  if (!groupSettings[threadId]) {
    groupSettings[threadId] = {};
  }

  const newStatus =
    status === "on"
      ? true
      : status === "off"
        ? false
        : !groupSettings[threadId].removeLinks;
  groupSettings[threadId].removeLinks = newStatus;
  isChangeSetting = true;
  const statusText = newStatus ? "bật" : "tắt";
  const caption = `Chức năng xóa link đã được ${statusText}!`;
  await sendMessageStateQuote(api, message, caption, newStatus, 300000);

  return isChangeSetting;
}

async function handleLinkMessage(
  api,
  message,
  groupSettings,
  isAdminBox,
  threadId,
  senderId,
  senderName
) {
  let content = message.data.content;
  content = content.title ? content.title : content;
  const isRecommendedMessage = message.data.msgType === "chat.recommended";
  const isImage = message.data.msgType === "chat.photo";
  const isPlainText = typeof content === "string";
  let isDeleteLink = false;
  const botId = getBotId();
  const isUserWhiteList = isInWhiteList(groupSettings, threadId, senderId);

  if (isUserWhiteList) return isDeleteLink;

  if (isRecommendedMessage) {
    await api.deleteMessage(message, false).catch(console.error);
    isDeleteLink = true;
  }

  if (!isDeleteLink && isImage) {
    const linkImage = message.data?.content?.href;
    if (linkImage) {
      const result = await scanQRCode(linkImage);
      if (result.success) {
        // Kiểm tra QR code content có chứa link bị cấm không
        if (checkLink(result.data.content)) {
          await api.deleteMessage(message, false).catch(console.error);
          isDeleteLink = true;
        }
      }
    }
  }

  const hasLink = isPlainText && checkLink(content);

  if (!isDeleteLink && hasLink) {
    // Không cần kiểm tra lại bằng linkRegex vì checkLink() đã xử lý whitelist
    await api.deleteMessage(message, false).catch(console.error);
    isDeleteLink = true;
  }

  if (isDeleteLink) {
    if (!isUserWhiteList) {
      await updateLinkCount(
        api,
        message,
        threadId,
        senderId,
        senderName,
        botId,
        isAdminBox
      );
    }
  }
  return isDeleteLink;
}

async function updateLinkCount(
  api,
  message,
  threadId,
  senderId,
  senderName,
  botId,
  isAdminBox
) {
  if (!linkSendCount[senderId]) {
    linkSendCount[senderId] = 0;
    linkSendTime[senderId] = Date.now();
  }

  linkSendCount[senderId]++;

  if (isAdminBox && senderId !== botId) {
    return;
  }

  if (Date.now() - linkSendTime[senderId] < 60 * 1000) {
    if (linkSendCount[senderId] > 2) {
      await blockUser(api, message, threadId, senderId, senderName);
      return;
    }
  } else {
    linkSendCount[senderId] = 1;
    linkSendTime[senderId] = Date.now();
  }

  await sendWarningMessage(api, message, senderId, senderName, linkSendCount[senderId]);
}

async function blockUser(api, message, threadId, senderId, senderName) {
  try {
    await api.blockUsers(threadId, [senderId]);
    const groupInfo = await getGroupInfoData(api, threadId);
    const userInfo = await getUserInfoData(api, senderId);
    const imagePath = await createBlockSpamLinkImage(
      userInfo,
      groupInfo.name,
      groupInfo.groupType,
      userInfo.gender
    );

    await api.sendMessage(
      {
        msg: "",
        attachments: imagePath ? [imagePath] : [],
        quote: message,
      },
      threadId,
      MessageType.GroupMessage
    );

    try {
      await api.sendMessage(
        {
          msg: `Chào [ ${senderName} ]\nBạn đã bị chặn khỏi nhóm vì gửi quá nhiều link!`,
          attachments: imagePath ? [imagePath] : [],
          quote: message,
        },
        senderId,
        MessageType.DirectMessage
      );
    } catch (error) {
      console.error(`Không thể gửi tin nhắn tới ${senderId}:`, error.message);
    }

    await clearImagePath(imagePath);
  } catch {
    console.error(`Không thể chặn người dùng ${senderName}`);
  }
}

async function sendWarningMessage(api, message, senderId, senderName, count) {
  try {
    let caption = `⚠️ Cảnh cáo ${senderName}!\nỞ đây N Q D cấm gửi link (trừ YouTube & TikTok)`;
    switch (count) {
      case 2:
        caption = `⚠️ Cảnh cáo ${senderName}!\nNgừng send link không được phép, trước khi, mọi chuyện dần tồi tệ hơn!\n✅ Được phép: YouTube, TikTok\n❌ Bị cấm: Tất cả link khác`;
        break;
    }
    await api.sendMessage(
      {
        msg: caption,
        mentions: [
          MessageMention(senderId, senderName.length, "⚠️ Cảnh cáo ".length),
        ],
        quote: message,
        ttl: 300000,
      },
      message.threadId,
      MessageType.GroupMessage
    );
    await api.sendMessage(
      {
        msg: `Admin đã chặn gửi link trong nhóm, link của ${senderName} bị xóa!\n✅ Được phép: YouTube, TikTok\n❌ Bị cấm: Tất cả link khác`,
        quote: message,
      },
      senderId,
      MessageType.DirectMessage
    );
  } catch (error) {
    console.error(`Không thể gửi tin nhắn tới ${senderId}:`, error.message);
  }
}
