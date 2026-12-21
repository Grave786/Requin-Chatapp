const { getIdentityAuditLogModel } = require("../models/IdentityAuditLog");

async function writeAuditLog({
  actorId = null,
  targetUserId = null,
  action,
  appCode = "IDENTITY",
  metadata = {},
  ip = "",
}) {
  try {
    const IdentityAuditLog = getIdentityAuditLogModel();
    await IdentityAuditLog.create({
      actorId,
      targetUserId,
      action,
      appCode,
      metadata,
      ip,
    });
  } catch (err) {
    console.error("Identity audit log error:", err.message);
  }
}

module.exports = { writeAuditLog };
