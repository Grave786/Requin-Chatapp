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

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatMessageTime(dateValue) {
  if (!dateValue) return "";
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return "";
  const hours24 = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, "0");
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${minutes} ${period}`;
}

export function formatFullDateTime(dateValue) {
  if (!dateValue) return "";
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return "";
  const day = d.getDate();
  const month = SHORT_MONTHS[d.getMonth()] || "";
  const year = d.getFullYear();
  return `${day} ${month} ${year}, ${formatMessageTime(d)}`;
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
    return formatMessageTime(d);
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
  const text = String(rawText || "").trim();
  const fileName = messageDetails?.fileName || messageDetails?.files?.name || "";
  const explicitKind = String(messageDetails?.kind || "").toLowerCase();
  const mime = String(
    messageDetails?.mimeType || messageDetails?.files?.type || ""
  ).toLowerCase();

  if (text === "This message was deleted" || text === "Message deleted") {
    return { icon: null, text: "This message was deleted" };
  }

  if (messageType === "call") {
    const isVideo = /video/i.test(text);
    const isMissed = /missed/i.test(text);
    return {
      icon: isVideo ? "videocam-outline" : "call-outline",
      text: isMissed ? "Missed call" : isVideo ? "Video call" : "Voice call",
    };
  }

  if (messageType === "feedback" || /^Feedback:\s*/i.test(text)) {
    const body = text.replace(/^Feedback:\s*/i, "").trim();
    return {
      icon: "chatbox-ellipses-outline",
      text: body ? `Feedback: ${body}` : "Feedback",
    };
  }

  if (explicitKind === "image" || mime.startsWith("image/")) {
    return { icon: "image-outline", text: "Photo" };
  }
  if (explicitKind === "video" || mime.startsWith("video/")) {
    return { icon: "videocam-outline", text: "Video" };
  }
  if (explicitKind === "voice" || explicitKind === "audio" || mime.startsWith("audio/")) {
    return { icon: "mic-outline", text: "Voice message" };
  }
  if (explicitKind === "document" || explicitKind === "file") {
    return { icon: "document-outline", text: fileName || "File" };
  }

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
  if (!cleaned && fileName) {
    return { icon: "document-outline", text: fileName };
  }

  return { icon: null, text: cleaned };
}

export function formatMessagePreview(rawText = "", messageDetails = null, messageType = "") {
  return getPreviewMeta(rawText, messageDetails, messageType).text;
}

const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatMonthYear(dateValue) {
  if (!dateValue) return "Older";
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return "Older";
  return `${FULL_MONTHS[d.getMonth()] || ""} ${d.getFullYear()}`.trim();
}

export function resolveSenderName(raw) {
  if (!raw) return "Unknown member";
  let candidate = "";
  if (typeof raw === "object") {
    const full = [raw.firstName, raw.lastName].filter(Boolean).join(" ").trim();
    candidate = String(raw.senderName || raw.username || raw.name || full || "").trim();
  } else {
    candidate = String(raw).trim();
  }
  if (!candidate || candidate.toLowerCase() === "former user") {
    return "Unknown member";
  }
  return candidate;
}

export function formatCallDuration(seconds = 0) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function getCallDayKey(dateValue) {
  if (!dateValue) return "";
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatCallDayLabel(dateValue) {
  if (!dateValue) return "";
  const d = new Date(dateValue);
  if (isNaN(d.getTime())) return "";

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round(
    (startOfToday.getTime() - startOfTarget.getTime()) / (24 * 60 * 60 * 1000)
  );

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  const day = String(d.getDate()).padStart(2, "0");
  const month = FULL_MONTHS[d.getMonth()] || "";
  const year = d.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatCallTime(dateValue) {
  return formatMessageTime(dateValue);
}

export function formatDurationLong(seconds = 0) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (total < 60) {
    return `${total} ${total === 1 ? "second" : "seconds"}`;
  }
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
  }
  return secs > 0 ? `${mins} min ${secs} sec` : `${mins} min`;
}
