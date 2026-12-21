const crypto = require("crypto");
const mongoose = require("mongoose");
const Feedback = require("../models/feedbackModel");
const {
  s3,
  sanitizeFileName,
  buildSpacesObjectUrl,
  signSpacesUrl,
} = require("../utils/fileUploadGuard");
const { findHrmsUsersByIds } = require("../utils/hrmsIdentityResolver");

const ALLOWED_TYPES = new Set(["comments", "bug", "question"]);
const ALLOWED_IMAGE_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const MAX_FILES = 3;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_PER_HOUR = 5;

function getBucketName() {
  return process.env.AWS_BUCKETNAME || process.env.SPACES_BUCKET || "";
}

async function submitFeedback(req, res) {
  try {
    const userId = String(req.identity?.subjectId || "").trim();
    const organizationId = String(req.identity?.orgId || "").trim();
    if (!userId) {
      return res.status(401).json({ ok: false, msg: "Unauthorized" });
    }

    const type = String(req.body?.type || "").trim().toLowerCase();
    if (!ALLOWED_TYPES.has(type)) {
      return res.status(400).json({
        ok: false,
        msg: "Feedback type must be comments, bug, or question.",
      });
    }

    const message = String(req.body?.message || "").trim();
    if (message.length < 5 || message.length > 1000) {
      return res.status(400).json({
        ok: false,
        msg: "Feedback message must be between 5 and 1000 characters.",
      });
    }

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentCount = await Feedback.countDocuments({
      userId,
      createdAt: { $gte: oneHourAgo },
    });
    if (recentCount >= MAX_PER_HOUR) {
      return res.status(429).json({
        ok: false,
        msg: "Too many feedback submissions. Please try again later.",
      });
    }

    let rawFiles = req.files?.files || [];
    if (!Array.isArray(rawFiles)) {
      rawFiles = rawFiles ? [rawFiles] : [];
    }
    if (rawFiles.length > MAX_FILES) {
      return res.status(400).json({
        ok: false,
        msg: `Maximum ${MAX_FILES} image attachments allowed.`,
      });
    }

    for (const f of rawFiles) {
      const mime = String(f?.mimetype || "").toLowerCase();
      if (!ALLOWED_IMAGE_MIMES.has(mime)) {
        return res.status(400).json({
          ok: false,
          msg: "Only PNG, JPG, WebP, and GIF images are allowed.",
        });
      }
      if (!f?.data || Number(f.size || 0) <= 0 || Number(f.size || 0) > MAX_FILE_BYTES) {
        return res.status(400).json({
          ok: false,
          msg: "Each image must be between 1 byte and 5 MB.",
        });
      }
    }

    let parsedContext = {};
    if (req.body?.context) {
      try {
        const ctx =
          typeof req.body.context === "string"
            ? JSON.parse(req.body.context)
            : req.body.context;
        if (ctx && typeof ctx === "object") {
          parsedContext = {
            platform: String(ctx.platform || "web").slice(0, 32),
            view: String(ctx.view || "").slice(0, 120),
            userAgent: String(ctx.userAgent || "").slice(0, 200),
            utcTime: String(ctx.utcTime || new Date().toISOString()).slice(0, 40),
          };
        }
      } catch {
        parsedContext = {};
      }
    }

    const attachments = [];
    if (rawFiles.length > 0) {
      const bucket = getBucketName();
      if (!bucket) {
        return res.status(500).json({
          ok: false,
          msg: "Storage bucket is not configured.",
        });
      }
      const safeOrg = organizationId.replace(/[^\w-]/g, "") || "org";
      const safeUser = userId.replace(/[^\w-]/g, "");

      for (const f of rawFiles) {
        const safeName = sanitizeFileName(f.name || "screenshot.png");
        const rand = crypto.randomBytes(8).toString("hex");
        const key = `feedback/${safeOrg}/${safeUser}/${Date.now()}-${rand}-${safeName}`;
        await s3
          .upload({
            Bucket: bucket,
            Key: key,
            Body: f.data,
            ContentType: String(f.mimetype).toLowerCase(),
            ACL: "private",
          })
          .promise();

        attachments.push({
          key,
          name: safeName,
          size: Number(f.size),
          mime: String(f.mimetype).toLowerCase(),
        });
      }
    }

    await Feedback.create({
      organizationId,
      userId,
      type,
      message,
      attachments,
      context: parsedContext,
      status: "new",
      createdAt: new Date(),
    });

    return res.status(201).json({ ok: true });
  } catch (error) {
    console.error("submitFeedback error:", error.message);
    return res.status(500).json({
      ok: false,
      msg: "Could not submit feedback. Please try again.",
    });
  }
}

async function listFeedbackAdmin(req, res) {
  try {
    const organizationId = String(req.identity?.orgId || "").trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(20, parseInt(req.query.limit, 10) || 20));
    const typeFilter = String(req.query.type || "").trim().toLowerCase();
    const statusFilter = String(req.query.status || "").trim().toLowerCase();

    const filter = {};
    if (organizationId) {
      filter.organizationId = organizationId;
    }
    if (ALLOWED_TYPES.has(typeFilter)) {
      filter.type = typeFilter;
    }
    if (statusFilter === "new" || statusFilter === "resolved") {
      filter.status = statusFilter;
    }

    const docs = await Feedback.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit + 1)
      .lean();

    const hasMore = docs.length > limit;
    const pageDocs = docs.slice(0, limit);

    const userIds = Array.from(
      new Set(pageDocs.map((d) => String(d.userId || "").trim()).filter(Boolean))
    );
    const userMap = await findHrmsUsersByIds(userIds);

    const data = await Promise.all(
      pageDocs.map(async (d) => {
        const uid = String(d.userId || "").trim();
        const u = uid ? userMap.get(uid) : null;
        const senderName = String(u?.username || "").trim() || "Unknown member";
        const senderRole = String(
          u?.roleName || u?.designation || u?.hrmsRole || ""
        ).trim();

        const signedAttachments = await Promise.all(
          (Array.isArray(d.attachments) ? d.attachments : []).map(async (att) => {
            let url = "";
            if (att?.key) {
              url = await signSpacesUrl(buildSpacesObjectUrl(att.key), {
                expiresInSeconds: 300,
                downloadName: att.name || "attachment.png",
                inline: true,
              });
            }
            return {
              key: att.key,
              name: att.name,
              size: att.size,
              mime: att.mime,
              url,
            };
          })
        );

        return {
          id: String(d._id),
          type: d.type,
          message: d.message,
          status: d.status || "new",
          createdAt: d.createdAt,
          context: d.context || {},
          attachments: signedAttachments,
          sender: {
            id: uid,
            name: senderName,
            role: senderRole,
          },
        };
      })
    );

    return res.status(200).json({ ok: true, data, page, hasMore });
  } catch (error) {
    console.error("listFeedbackAdmin error:", error.message);
    return res.status(500).json({
      ok: false,
      msg: "Could not load feedback.",
    });
  }
}

async function updateFeedbackStatusAdmin(req, res) {
  try {
    const id = String(req.params.id || "").trim();
    const status = String(req.body?.status || "").trim().toLowerCase();
    const organizationId = String(req.identity?.orgId || "").trim();

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ ok: false, msg: "Invalid feedback id." });
    }
    if (status !== "new" && status !== "resolved") {
      return res.status(400).json({
        ok: false,
        msg: "Status must be 'new' or 'resolved'.",
      });
    }

    const filter = { _id: id };
    if (organizationId) {
      filter.organizationId = organizationId;
    }

    const updated = await Feedback.findOneAndUpdate(
      filter,
      { $set: { status } },
      { new: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ ok: false, msg: "Feedback not found." });
    }

    return res.status(200).json({
      ok: true,
      data: { id: String(updated._id), status: updated.status },
    });
  } catch (error) {
    console.error("updateFeedbackStatusAdmin error:", error.message);
    return res.status(500).json({
      ok: false,
      msg: "Could not update feedback status.",
    });
  }
}

module.exports = { submitFeedback, listFeedbackAdmin, updateFeedbackStatusAdmin };
