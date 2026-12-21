const crypto = require("crypto");
const path = require("path");
const AWS = require("aws-sdk");

const s3 = new AWS.S3({
  endpoint: "https://nyc3.digitaloceanspaces.com",
  region: "us-east-1",
  accessKeyId: process.env.AWS_ACCESSKEYID,
  secretAccessKey: process.env.AWS_SECRETACCESSKEY,
  signatureVersion: "v4",
  correctClockSkew: true,
});

const BLOCKED_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".svg",
  ".js",
  ".mjs",
  ".cjs",
  ".jsx",
  ".ts",
  ".tsx",
  ".php",
  ".py",
  ".rb",
  ".sh",
  ".bat",
  ".cmd",
  ".ps1",
  ".exe",
  ".dll",
  ".msi",
  ".vbs",
]);

const ALLOWED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".pdf",
  ".txt",
  ".csv",
  ".doc",
  ".docx",
  ".xls",
  ".xlsx",
  ".ppt",
  ".pptx",
  ".zip",
  ".webm",
  ".weba",
  ".ogg",
  ".opus",
  ".mp3",
  ".wav",
  ".m4a",
  ".aac",
  ".mp4",
  ".mov",
]);

const ALLOWED_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
  "application/x-zip-compressed",
  "audio/webm",
  "audio/ogg",
  "audio/opus",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "audio/aac",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "application/octet-stream",
]);

function checkMagicBytes(buffer, ext) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  if (ext === ".png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (ext === ".jpg" || ext === ".jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === ".gif") {
    return buffer.slice(0, 3).toString("ascii") === "GIF";
  }
  if (ext === ".pdf") {
    return buffer.slice(0, 4).toString("ascii") === "%PDF";
  }
  if (ext === ".webp" && buffer.length >= 12) {
    return (
      buffer.slice(0, 4).toString("ascii") === "RIFF" &&
      buffer.slice(8, 12).toString("ascii") === "WEBP"
    );
  }
  if (ext === ".zip" || ext === ".docx" || ext === ".xlsx" || ext === ".pptx") {
    return buffer[0] === 0x50 && buffer[1] === 0x4b;
  }
  return true;
}

const MAX_UPLOAD_BYTES = 1024 * 1024 * 1024; // 1 GB
const LEGACY_MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const SAFE_INLINE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".pdf",
  ".mp3",
  ".wav",
  ".ogg",
  ".m4a",
  ".mp4",
  ".webm",
  ".txt",
]);

function sanitizeFileName(rawName) {
  const base = path.basename(String(rawName || "file"));
  return base.replace(/[^\w.\-() ]+/g, "_").slice(0, 120) || "file";
}

function validateUploadFile(file, { maxSizeBytes = LEGACY_MAX_UPLOAD_BYTES } = {}) {
  if (!file || !file.data) {
    return { ok: false, error: "File is required." };
  }
  const size = Number(file.size || file.data.length || 0);
  if (size <= 0 || size > maxSizeBytes) {
    return {
      ok: false,
      error: `File size must be between 1 byte and ${Math.round(
        maxSizeBytes / (1024 * 1024)
      )} MB.`,
    };
  }

  const cleanName = sanitizeFileName(file.name);
  const ext = path.extname(cleanName).toLowerCase();
  const mime =
    String(file.mimetype || "").split(";")[0].trim().toLowerCase() ||
    "application/octet-stream";

  return { ok: true, cleanName, ext, mime, size };
}

function buildSpacesObjectUrl(key) {
  const bucket = String(process.env.AWS_BUCKETNAME || "").trim();
  const cleanKey = String(key || "").replace(/^\/+/, "");
  if (!bucket || !cleanKey) return "";
  return `https://${bucket}.nyc3.digitaloceanspaces.com/${cleanKey}`;
}

function buildUniqueObjectKey(folder, cleanName) {
  const uuid = crypto.randomUUID();
  const safeFolder = String(folder || "")
    .replace(/^\/+|\/+$/g, "")
    .replace(/\.\./g, "");
  return safeFolder
    ? `${safeFolder}/${Date.now()}-${uuid}-${cleanName}`
    : `${Date.now()}-${uuid}-${cleanName}`;
}

async function uploadPrivateObject({ buffer, key, contentType, originalName }) {
  const safeName = sanitizeFileName(originalName || key);
  const params = {
    Bucket: process.env.AWS_BUCKETNAME,
    Key: key,
    Body: buffer,
    ACL: "private",
    ContentDisposition: `inline; filename="${safeName}"`,
  };
  if (contentType) {
    params.ContentType = contentType;
  }
  const uploaded = await s3.upload(params).promise();
  return uploaded;
}

function extractBucketKey(fileUrl) {
  if (!fileUrl || typeof fileUrl !== "string" || !fileUrl.startsWith("http") || fileUrl.includes("..")) {
    return null;
  }
  try {
    const parsed = new URL(fileUrl);
    if (!parsed.hostname.includes("digitaloceanspaces.com")) {
      return null;
    }
    const bucket = String(process.env.AWS_BUCKETNAME || "").trim();
    let key = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
    if (bucket && key.startsWith(`${bucket}/`)) {
      key = key.slice(bucket.length + 1);
    }
    if (!key || key.includes("..")) return null;
    return key;
  } catch {
    return null;
  }
}

const SIGNED_URL_CACHE_MAX = 2000;
const SIGNED_URL_CACHE_TTL_MS = 5 * 60 * 1000; // 5 min (< 15 min default expiry)
const signedUrlCache = new Map();

function getCachedSignedUrl(cacheKey) {
  const entry = signedUrlCache.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    signedUrlCache.delete(cacheKey);
    return null;
  }
  return entry.url;
}

function setCachedSignedUrl(cacheKey, url) {
  if (signedUrlCache.size >= SIGNED_URL_CACHE_MAX) {
    const oldestKey = signedUrlCache.keys().next().value;
    if (oldestKey !== undefined) signedUrlCache.delete(oldestKey);
  }
  signedUrlCache.set(cacheKey, {
    url,
    expiresAt: Date.now() + SIGNED_URL_CACHE_TTL_MS,
  });
}

async function signSpacesUrl(
  fileUrl,
  { expiresInSeconds = 900, downloadName = "", inline = false } = {}
) {
  const key = extractBucketKey(fileUrl);
  if (!key || !process.env.AWS_BUCKETNAME) {
    return fileUrl;
  }
  const canCache = !downloadName && !inline && expiresInSeconds >= 600;
  const cacheKey = canCache ? `${process.env.AWS_BUCKETNAME}:${key}` : "";
  if (canCache) {
    const cached = getCachedSignedUrl(cacheKey);
    if (cached) return cached;
  }
  try {
    const params = {
      Bucket: process.env.AWS_BUCKETNAME,
      Key: key,
      Expires: expiresInSeconds,
    };
    if (inline) {
      const safeName = sanitizeFileName(downloadName || path.basename(key));
      params.ResponseContentDisposition = `inline; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(
        safeName
      )}`;
    } else if (downloadName) {
      const safeName = sanitizeFileName(downloadName);
      params.ResponseContentDisposition = `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(
        safeName
      )}`;
    }
    const signed = await s3.getSignedUrlPromise("getObject", params);
    if (canCache && signed) {
      setCachedSignedUrl(cacheKey, signed);
    }
    return signed;
  } catch {
    return fileUrl;
  }
}

module.exports = {
  s3,
  MAX_UPLOAD_BYTES,
  LEGACY_MAX_UPLOAD_BYTES,
  SAFE_INLINE_EXTENSIONS,
  validateUploadFile,
  sanitizeFileName,
  buildUniqueObjectKey,
  buildSpacesObjectUrl,
  uploadPrivateObject,
  extractBucketKey,
  signSpacesUrl,
};
