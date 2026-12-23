const crypto = require("crypto");
const path = require("path");
const { PassThrough } = require("stream");
const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();

const Chat = require("../models/chatModel");
const Channel = require("../models/ChannelModel");
const Messages = require("../models/messageModel");
const { verifyToken, requirePermission } = require("../middleware/authMiddleware");
const { uploadRateLimiter } = require("../middleware/rateLimitMiddleware");
const { listAuthorizedChatUsers } = require("../utils/hrmsIdentityResolver");
const { authorizeMessageConversation } = require("../utils/conversationAuth");
const {
  s3,
  MAX_UPLOAD_BYTES,
  SAFE_INLINE_EXTENSIONS,
  sanitizeFileName,
  buildSpacesObjectUrl,
  signSpacesUrl,
} = require("../utils/fileUploadGuard");

const DEFAULT_PART_SIZE = 8 * 1024 * 1024; // 8 MB
const MAX_PART_SIZE = 16 * 1024 * 1024; // 16 MB
const MAX_PARTS = 10000;
const UPLOAD_SESSION_TTL_MS = 60 * 60 * 1000; // 1 hour
const PENDING_COUNT_TTL_MS = 10 * 60 * 1000; // 10 min for concurrency count
const COMPLETED_RETENTION_MS = 10 * 60 * 1000; // 10 min for message attach
const MAX_CONCURRENT_PER_USER = 3;

const uploadSessions = new Map();

function countActiveUploadsForUser(userId) {
  let count = 0;
  const now = Date.now();
  for (const s of uploadSessions.values()) {
    const ageMs = now - Number(s.createdAt || 0);
    if (
      s.userId === userId &&
      !s.completed &&
      s.expiresAt > now &&
      ageMs < PENDING_COUNT_TTL_MS
    ) {
      count += 1;
    }
  }
  return count;
}

async function abortSpacesUploadIfActive(session) {
  if (!session || session.completed || !process.env.AWS_BUCKETNAME) return;
  try {
    if (session.mode === "multipart" && session.uploadId) {
      await s3
        .abortMultipartUpload({
          Bucket: process.env.AWS_BUCKETNAME,
          Key: session.key,
          UploadId: session.uploadId,
        })
        .promise();
    }
  } catch {
    // ignore cleanup errors
  }
}

function scheduleSessionCleanup(uploadId, delayMs) {
  const timer = setTimeout(async () => {
    const sess = uploadSessions.get(uploadId);
    if (!sess) return;
    if (!sess.completed) {
      await abortSpacesUploadIfActive(sess);
    }
    uploadSessions.delete(uploadId);
  }, delayMs);
  if (typeof timer.unref === "function") timer.unref();
}

function computePartSize(totalSize) {
  let partSize = DEFAULT_PART_SIZE;
  while (Math.ceil(totalSize / partSize) > MAX_PARTS && partSize < MAX_PART_SIZE) {
    partSize = Math.min(MAX_PART_SIZE, partSize * 2);
  }
  return partSize;
}

async function verifyConversationAccess({
  conversationType,
  conversationId,
  identity,
}) {
  const userId = String(identity?.subjectId || "");
  const orgId = identity?.orgId ? String(identity.orgId) : "";
  const isGlobalSuper = identity?.globalRole === "super_admin";

  if (conversationType === "group") {
    if (!mongoose.isValidObjectId(conversationId)) {
      return { ok: false, status: 400, msg: "Invalid group id" };
    }
    const chat = await Chat.findById(conversationId)
      .select("isGroupChat users")
      .lean();
    if (!chat || !chat.isGroupChat) {
      return { ok: false, status: 404, msg: "Group not found" };
    }
    const member = (chat.users || []).find(
      (u) => String(u?.userId || "") === userId
    );
    if (!member || member.status === "left") {
      return { ok: false, status: 403, msg: "Forbidden: Not an active group member" };
    }
    return { ok: true, canonicalId: String(chat._id) };
  }

  if (conversationType === "channel") {
    if (!mongoose.isValidObjectId(conversationId)) {
      return { ok: false, status: 400, msg: "Invalid channel id" };
    }
    const channel = await Channel.findById(conversationId)
      .select("isChannel participants privacy status")
      .lean();
    if (!channel || !channel.isChannel) {
      return { ok: false, status: 404, msg: "Channel not found" };
    }
    const isParticipant = (channel.participants || []).some(
      (p) => String(p?.user?._id || p?.user || p?.userId || "") === userId
    );
    const isApprovedPublic =
      channel.privacy === "public" && channel.status === "approved";
    if (!isParticipant && !isApprovedPublic && !isGlobalSuper) {
      return { ok: false, status: 403, msg: "Forbidden: Not a channel member" };
    }
    return { ok: true, canonicalId: String(channel._id) };
  }

  if (conversationType === "thread") {
    if (!mongoose.isValidObjectId(conversationId)) {
      return { ok: false, status: 400, msg: "Invalid thread parent id" };
    }
    const parentDoc = await Messages.findById(conversationId).lean();
    if (!parentDoc) {
      return { ok: false, status: 404, msg: "Parent message not found" };
    }
    const authz = await authorizeMessageConversation(parentDoc, identity, {
      requireWrite: true,
    });
    if (!authz.allowed) {
      return { ok: false, status: authz.status || 403, msg: authz.msg };
    }
    return { ok: true, canonicalId: String(parentDoc._id) };
  }

  if (conversationType === "dm") {
    const orgUsers = await listAuthorizedChatUsers({
      excludeId: null,
      orgId,
      isGlobalSuper,
    });
    const peer = (orgUsers || []).find(
      (u) =>
        String(u?._id || "") === conversationId ||
        String(u?.username || "").trim().toLowerCase() ===
          conversationId.toLowerCase()
    );
    if (!peer?._id) {
      return {
        ok: false,
        status: 403,
        msg: "Forbidden: Recipient not accessible in your organization",
      };
    }
    return { ok: true, canonicalId: String(peer._id) };
  }

  return { ok: false, status: 400, msg: "Invalid conversationType" };
}

function consumeVerifiedUpload({
  key,
  uploadId,
  userId,
  conversationType,
  conversationId,
}) {
  if (!key || !uploadId || !userId) return null;
  const session = uploadSessions.get(String(uploadId));
  if (!session || !session.completed) return null;
  if (String(session.userId) !== String(userId)) return null;
  if (String(session.key) !== String(key)) return null;
  if (
    conversationType &&
    session.conversationType !== String(conversationType)
  ) {
    return null;
  }
  if (
    conversationId &&
    String(session.conversationId) !== String(conversationId) &&
    conversationType !== "dm"
  ) {
    return null;
  }
  uploadSessions.delete(String(uploadId));
  return session;
}

router.use(verifyToken);

router.get("/config", (req, res) => {
  return res.status(200).json({
    status: true,
    maxUploadBytes: MAX_UPLOAD_BYTES,
    partSize: DEFAULT_PART_SIZE,
  });
});

router.post(
  "/init",
  uploadRateLimiter,
  requirePermission("chat:file", "chat:send"),
  async (req, res) => {
    try {
      if (!process.env.AWS_BUCKETNAME) {
        return res
          .status(500)
          .json({ status: false, msg: "File storage is not configured" });
      }

      const userId = String(req.identity?.subjectId || "");
      const orgId = String(req.identity?.orgId || "default");
      const { fileName, size, mimeType, conversationType, conversationId } =
        req.body || {};

      const numericSize = Number(size);
      if (
        !Number.isFinite(numericSize) ||
        numericSize <= 0 ||
        numericSize > MAX_UPLOAD_BYTES
      ) {
        return res.status(400).json({
          status: false,
          msg: `File size must be between 1 byte and ${Math.round(
            MAX_UPLOAD_BYTES / (1024 * 1024 * 1024)
          )} GB`,
        });
      }

      if (countActiveUploadsForUser(userId) >= MAX_CONCURRENT_PER_USER) {
        return res.status(429).json({
          status: false,
          msg: `Maximum ${MAX_CONCURRENT_PER_USER} concurrent uploads allowed`,
        });
      }

      const cleanType = String(conversationType || "").trim().toLowerCase();
      const cleanConvId = String(conversationId || "").trim();
      const access = await verifyConversationAccess({
        conversationType: cleanType,
        conversationId: cleanConvId,
        identity: req.identity,
      });
      if (!access.ok) {
        return res
          .status(access.status || 403)
          .json({ status: false, msg: access.msg });
      }

      const cleanName = sanitizeFileName(fileName);
      const ext = path.extname(cleanName).toLowerCase();
      const rawMime = String(mimeType || "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      const safeContentType =
        SAFE_INLINE_EXTENSIONS.has(ext) &&
        rawMime &&
        rawMime !== "text/html" &&
        rawMime !== "image/svg+xml"
          ? rawMime
          : "application/octet-stream";

      const key = `chat/${orgId}/${cleanType}/${access.canonicalId}/${crypto.randomUUID()}/${cleanName}`;
      const partSize = computePartSize(numericSize);

      if (numericSize <= partSize) {
        const uploadId = `single_${crypto.randomUUID()}`;
        const putUrl = await s3.getSignedUrlPromise("putObject", {
          Bucket: process.env.AWS_BUCKETNAME,
          Key: key,
          ContentType: safeContentType,
          Expires: 3600,
        });
        uploadSessions.set(uploadId, {
          uploadId,
          mode: "single",
          userId,
          orgId,
          conversationType: cleanType,
          conversationId: access.canonicalId,
          key,
          fileName: cleanName,
          declaredSize: numericSize,
          mimeType: rawMime || safeContentType,
          contentType: safeContentType,
          completed: false,
          createdAt: Date.now(),
          expiresAt: Date.now() + UPLOAD_SESSION_TTL_MS,
        });
        scheduleSessionCleanup(uploadId, UPLOAD_SESSION_TTL_MS);

        return res.status(200).json({
          status: true,
          mode: "single",
          uploadId,
          key,
          partSize,
          putUrl,
          parts: [],
          maxUploadBytes: MAX_UPLOAD_BYTES,
        });
      }

      const created = await s3
        .createMultipartUpload({
          Bucket: process.env.AWS_BUCKETNAME,
          Key: key,
          ACL: "private",
          ContentType: safeContentType,
          ContentDisposition: SAFE_INLINE_EXTENSIONS.has(ext)
            ? `inline; filename="${cleanName}"`
            : `attachment; filename="${cleanName}"`,
        })
        .promise();

      const uploadId = created.UploadId;
      const totalParts = Math.ceil(numericSize / partSize);
      const partPromises = [];
      for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
        partPromises.push(
          s3
            .getSignedUrlPromise("uploadPart", {
              Bucket: process.env.AWS_BUCKETNAME,
              Key: key,
              UploadId: uploadId,
              PartNumber: partNumber,
              Expires: 3600,
            })
            .then((url) => ({ partNumber, url }))
        );
      }
      const parts = await Promise.all(partPromises);

      uploadSessions.set(uploadId, {
        uploadId,
        mode: "multipart",
        userId,
        orgId,
        conversationType: cleanType,
        conversationId: access.canonicalId,
        key,
        fileName: cleanName,
        declaredSize: numericSize,
        mimeType: rawMime || safeContentType,
        completed: false,
        createdAt: Date.now(),
        expiresAt: Date.now() + UPLOAD_SESSION_TTL_MS,
      });
      scheduleSessionCleanup(uploadId, UPLOAD_SESSION_TTL_MS);

      return res.status(200).json({
        status: true,
        mode: "multipart",
        uploadId,
        key,
        partSize,
        parts,
        maxUploadBytes: MAX_UPLOAD_BYTES,
      });
    } catch (err) {
      console.error("uploads/init error:", err.message);
      return res
        .status(500)
        .json({ status: false, msg: "Failed to initialize upload" });
    }
  }
);

router.put(
  "/:uploadId/data",
  requirePermission("chat:file", "chat:send"),
  async (req, res) => {
    const userId = String(req.identity?.subjectId || "");
    const uploadId = String(req.params.uploadId || "");
    const session = uploadSessions.get(uploadId);

    if (
      !session ||
      session.userId !== userId ||
      session.completed ||
      Date.now() > session.expiresAt
    ) {
      return res
        .status(404)
        .json({ status: false, msg: "Upload session not found or expired" });
    }

    if (!process.env.AWS_BUCKETNAME) {
      return res
        .status(500)
        .json({ status: false, msg: "File storage is not configured" });
    }

    const pass = new PassThrough();
    let bytesReceived = 0;
    let abortedOrFailed = false;
    let sizeExceeded = false;

    const releaseSlot = async () => {
      await abortSpacesUploadIfActive(session);
      uploadSessions.delete(session.uploadId);
    };

    const onAbort = () => {
      if (abortedOrFailed) return;
      abortedOrFailed = true;
      req.unpipe(pass);
      pass.destroy(new Error("Client aborted upload"));
      releaseSlot().catch(() => {});
    };

    req.on("aborted", onAbort);
    res.on("close", () => {
      if (!res.writableEnded) {
        onAbort();
      }
    });

    req.on("data", (chunk) => {
      bytesReceived += chunk.length;
      if (bytesReceived > MAX_UPLOAD_BYTES && !sizeExceeded) {
        sizeExceeded = true;
        abortedOrFailed = true;
        req.unpipe(pass);
        const err = new Error("File exceeds maximum allowed size");
        err.statusCode = 413;
        pass.destroy(err);
      }
    });

    req.on("error", (err) => {
      if (abortedOrFailed) return;
      abortedOrFailed = true;
      pass.destroy(err);
    });

    req.pipe(pass);

    try {
      const uploaded = await s3
        .upload({
          Bucket: process.env.AWS_BUCKETNAME,
          Key: session.key,
          Body: pass,
          ContentType:
            session.contentType ||
            session.mimeType ||
            "application/octet-stream",
        })
        .promise();

      if (abortedOrFailed || sizeExceeded) {
        await releaseSlot();
        if (!res.headersSent) {
          return res.status(sizeExceeded ? 413 : 499).json({
            status: false,
            msg: sizeExceeded
              ? "File exceeds maximum allowed size"
              : "Upload aborted",
          });
        }
        return;
      }

      return res.status(200).json({
        status: true,
        etag: uploaded?.ETag || "",
      });
    } catch (err) {
      await releaseSlot();
      if (!res.headersSent) {
        const status = sizeExceeded || err?.statusCode === 413 ? 413 : 500;
        return res.status(status).json({
          status: false,
          msg: sizeExceeded
            ? "File exceeds maximum allowed size"
            : "Failed to upload file data",
        });
      }
    }
  }
);

router.post(
  "/complete",
  requirePermission("chat:file", "chat:send"),
  async (req, res) => {
    try {
      const userId = String(req.identity?.subjectId || "");
      const { key, uploadId, parts } = req.body || {};
      const session = uploadSessions.get(String(uploadId || ""));

      if (
        !session ||
        session.userId !== userId ||
        session.key !== String(key || "") ||
        Date.now() > session.expiresAt
      ) {
        return res
          .status(404)
          .json({ status: false, msg: "Upload session not found or expired" });
      }

      if (session.mode === "multipart") {
        const cleanParts = (Array.isArray(parts) ? parts : [])
          .map((p) => ({
            PartNumber: Number(p.partNumber),
            ETag: String(p.etag || "").trim(),
          }))
          .filter((p) => p.PartNumber >= 1 && p.ETag)
          .sort((a, b) => a.PartNumber - b.PartNumber);

        await s3
          .completeMultipartUpload({
            Bucket: process.env.AWS_BUCKETNAME,
            Key: session.key,
            UploadId: session.uploadId,
            MultipartUpload: { Parts: cleanParts },
          })
          .promise();
      }

      const declaredRaw = Number(session.declaredSize);
      const hasValidDeclared = Number.isFinite(declaredRaw) && declaredRaw > 0;
      const declaredSize = Number.isFinite(declaredRaw) ? declaredRaw : 0;

      let head = null;
      let headMissing = false;
      let actualSize = 0;

      for (let attempt = 1; attempt <= 3; attempt++) {
        headMissing = false;
        try {
          head = await s3
            .headObject({
              Bucket: process.env.AWS_BUCKETNAME,
              Key: session.key,
            })
            .promise();
          actualSize = Number(head?.ContentLength || 0);
          const sizeMatchesOrAllowed =
            actualSize > 0 &&
            actualSize <= MAX_UPLOAD_BYTES &&
            (!hasValidDeclared || actualSize === declaredSize);
          if (sizeMatchesOrAllowed) {
            break;
          }
        } catch (headErr) {
          const code = String(headErr?.code || "");
          if (
            headErr?.statusCode === 404 ||
            code === "NotFound" ||
            code === "NoSuchKey"
          ) {
            headMissing = true;
            actualSize = 0;
          } else {
            throw headErr;
          }
        }
        if (attempt < 3) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }

      const sizeOk =
        !headMissing &&
        actualSize > 0 &&
        actualSize <= MAX_UPLOAD_BYTES &&
        (!hasValidDeclared || actualSize === declaredSize);

      if (!sizeOk) {
        if (!headMissing) {
          await s3
            .deleteObject({
              Bucket: process.env.AWS_BUCKETNAME,
              Key: session.key,
            })
            .promise()
            .catch(() => {});
        }
        uploadSessions.delete(session.uploadId);
        return res.status(400).json({
          status: false,
          code: headMissing || actualSize <= 0 ? "NOT_FOUND" : "SIZE_MISMATCH",
          declared: declaredSize,
          actual: actualSize,
          msg: "Uploaded file size verification failed",
        });
      }

      session.completed = true;
      session.size = actualSize;
      scheduleSessionCleanup(session.uploadId, COMPLETED_RETENTION_MS);

      const url = buildSpacesObjectUrl(session.key);
      const signedUrl = await signSpacesUrl(url);

      return res.status(200).json({
        status: true,
        file: {
          key: session.key,
          uploadId: session.uploadId,
          url,
          signedUrl,
          fileName: session.fileName,
          size: actualSize,
          mimeType: session.mimeType,
        },
      });
    } catch (err) {
      console.error("uploads/complete error:", err.message);
      const { key, uploadId } = req.body || {};
      const sess = uploadSessions.get(String(uploadId || ""));
      const userId = String(req.identity?.subjectId || "");
      if (sess && sess.userId === userId && sess.key === String(key || "") && !sess.completed) {
        await abortSpacesUploadIfActive(sess);
        uploadSessions.delete(sess.uploadId);
      }
      return res
        .status(500)
        .json({ status: false, msg: "Failed to complete upload" });
    }
  }
);

router.post(
  "/abort",
  requirePermission("chat:file", "chat:send"),
  async (req, res) => {
    try {
      const userId = String(req.identity?.subjectId || "");
      const { key, uploadId } = req.body || {};
      const session = uploadSessions.get(String(uploadId || ""));
      if (session && session.userId === userId && session.key === String(key || "")) {
        await abortSpacesUploadIfActive(session);
        uploadSessions.delete(session.uploadId);
      }
      return res.status(200).json({ status: true });
    } catch {
      return res.status(200).json({ status: true });
    }
  }
);

router.consumeVerifiedUpload = consumeVerifiedUpload;

module.exports = router;
