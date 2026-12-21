export function toId(x) {
  if (x === null || x === undefined) return "";
  if (typeof x === "object") {
    const raw = x._id ?? x.id ?? x.userId ?? x.chatId ?? x.channelId ?? "";
    return raw !== null && raw !== undefined ? String(raw).trim() : "";
  }
  return String(x).trim();
}

export function getInitials(name = "") {
  const trimmed = String(name || "").trim();
  if (!trimmed || trimmed.toLowerCase() === "unknown member") return "?";
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function formatChatTime(dateValue) {
  if (!dateValue) return "";
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return "";

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round(
    (startOfToday.getTime() - startOfTarget.getTime()) / (24 * 60 * 60 * 1000)
  );

  if (diffDays === 0) {
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }
  if (diffDays === 1) {
    return "Yesterday";
  }

  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

export function getPreviewMeta(rawText = "", messageDetails = null, messageType = "") {
  if (messageType === "call") {
    return { icon: "call-outline", text: "Call" };
  }
  const text = String(rawText || "").trim();
  const fileName = messageDetails?.fileName || messageDetails?.files?.name || "";

  if (/^https?:\/\//i.test(text)) {
    const path = text.split("?")[0].split("#")[0].toLowerCase();
    if (/\.(jpe?g|png|webp|gif)$/i.test(path)) {
      return { icon: "image-outline", text: "Photo" };
    }
    if (/\.(webm|weba|ogg|opus|mp3|wav|m4a|aac)$/i.test(path)) {
      return { icon: "mic-outline", text: "Voice message" };
    }
    if (/\.(mp4|mov)$/i.test(path)) {
      return { icon: "videocam-outline", text: "Video" };
    }
    return { icon: "document-outline", text: fileName || "File" };
  }

  const cleaned = text
    .replace(/^[📞📷🎤🎥📎]\s*/u, "")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned === "Voice message") return { icon: "mic-outline", text: cleaned };
  if (cleaned === "Photo") return { icon: "image-outline", text: cleaned };
  if (cleaned === "Video") return { icon: "videocam-outline", text: cleaned };
  if (cleaned === "Call" || cleaned === "Voice Call" || cleaned === "Video Call") {
    return { icon: "call-outline", text: cleaned };
  }
  if (cleaned === "File" || (fileName && cleaned === fileName)) {
    return { icon: "document-outline", text: cleaned };
  }

  return { icon: null, text: cleaned };
}

export function formatMessagePreview(rawText = "", messageDetails = null, messageType = "") {
  return getPreviewMeta(rawText, messageDetails, messageType).text;
}
