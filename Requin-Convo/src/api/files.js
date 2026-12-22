import apiClient from "./client";
import { toId } from "../utils/format";
import { resolveSenderName } from "../utils/format";

export const FILES_PAGE_LIMIT = 30;

function detectKind(item) {
  const mk = String(item?.mediaKind || "").trim().toLowerCase();
  const mime = String(item?.mimeType || "").trim().toLowerCase();
  const name = String(item?.fileName || "").trim().toLowerCase();
  const extMatch = name.match(/\.([a-z0-9]+)$/i);
  const ext = extMatch ? extMatch[1] : "";

  if (mk === "image" || mime.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) {
    return "image";
  }
  if (mk === "video" || mime.startsWith("video/") || ["mp4", "mov", "webm", "mkv"].includes(ext)) {
    return "video";
  }
  if (mk === "audio" || mime.startsWith("audio/") || ["mp3", "wav", "ogg", "m4a", "aac", "opus", "weba"].includes(ext)) {
    return "audio";
  }
  if (mk === "pdf" || mime === "application/pdf" || ext === "pdf") {
    return "pdf";
  }
  if (["doc", "docx", "rtf"].includes(ext) || mime.includes("word")) {
    return "doc";
  }
  if (["xls", "xlsx", "csv"].includes(ext) || mime.includes("sheet") || mime.includes("excel")) {
    return "sheet";
  }
  if (["ppt", "pptx"].includes(ext) || mime.includes("presentation") || mime.includes("powerpoint")) {
    return "ppt";
  }
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext) || mime.includes("zip")) {
    return "zip";
  }
  return "generic";
}

export function normalizeSharedFile(item) {
  if (!item || typeof item !== "object") return null;
  const id = toId(item._id || item.id);
  const kind = detectKind(item);
  const isMedia = kind === "image" || kind === "video";
  return {
    id: id || `${item.createdAt || Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    messageId: id,
    url: String(item.url || "").trim(),
    fileName: String(item.fileName || "").trim() || "File",
    fileSize: Number(item.fileSize || 0),
    mimeType: String(item.mimeType || "").trim().toLowerCase(),
    mediaKind: kind,
    isMedia,
    durationSec: Number(item.durationSec || item.duration || 0),
    senderName: resolveSenderName(item.senderName || item.sender),
    conversationId: toId(item.conversationId),
    conversationType: String(item.conversationType || "").trim().toLowerCase(),
    conversationName: String(item.conversationName || "").trim(),
    createdAt: item.createdAt || "",
  };
}

export async function fetchSharedFiles({
  tab = "all",
  sharedBy = "all",
  page = 1,
  limit = FILES_PAGE_LIMIT,
  signal,
} = {}) {
  const res = await apiClient.get("/api/messages/getallmsgHistory", {
    params: {
      tab,
      sharedBy,
      page,
      limit,
    },
    timeout: 20000,
    signal,
  });

  const raw = Array.isArray(res.data?.data) ? res.data.data : [];
  const items = raw.map(normalizeSharedFile).filter(Boolean);

  return {
    items,
    counts: res.data?.counts || { all: 0, media: 0, docs: 0 },
    hasMore: Boolean(res.data?.hasMore),
    page,
  };
}
