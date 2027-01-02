function formatPasteTimestamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const mi = pad(d.getMinutes());
  const ss = pad(d.getSeconds());
  return `${yyyy}-${mm}-${dd} ${hh}-${mi}-${ss}`;
}

function getImageExtension(mimeType = "") {
  const sub = String(mimeType).toLowerCase().split("/")[1] || "";
  if (!sub) return "png";
  if (sub === "jpeg") return "jpg";
  if (sub.includes("svg")) return "svg";
  return sub.replace(/[^a-z0-9]/g, "") || "png";
}

function normalizePastedFile(file) {
  if (!file) return null;
  const mime = String(file.type || "").toLowerCase();
  const rawName = String(file.name || "").trim();
  if (!rawName && mime.startsWith("image/")) {
    const ext = getImageExtension(mime);
    const name = `Pasted image ${formatPasteTimestamp()}.${ext}`;
    try {
      return new File([file], name, {
        type: file.type || "image/png",
        lastModified: file.lastModified || Date.now(),
      });
    } catch {
      return file;
    }
  }
  return file;
}

export function getPastedFiles(clipboardData) {
  if (!clipboardData) return [];

  const collected = [];
  const seen = new Set();

  const addFile = (f) => {
    if (!f) return;
    const key = `${f.name || ""}:${f.size || 0}:${f.type || ""}:${f.lastModified || 0}`;
    if (seen.has(key)) return;
    seen.add(key);
    const normalized = normalizePastedFile(f);
    if (normalized) collected.push(normalized);
  };

  const directFiles = Array.from(clipboardData.files || []);
  for (const f of directFiles) {
    addFile(f);
  }

  const items = Array.from(clipboardData.items || []);
  for (const item of items) {
    if (item && item.kind === "file" && typeof item.getAsFile === "function") {
      addFile(item.getAsFile());
    }
  }

  return collected;
}

export function hasNonEmptyPlainText(clipboardData) {
  if (!clipboardData || typeof clipboardData.getData !== "function") {
    return false;
  }
  try {
    const text = clipboardData.getData("text/plain");
    return Boolean(text && text.trim().length > 0);
  } catch {
    return false;
  }
}
