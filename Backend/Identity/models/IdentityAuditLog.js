const mongoose = require("mongoose");
const { getIdentityConnection } = require("../config/identityDb");

function buildIdentityAuditLogSchema(m) {
  const schema = new m.Schema(
    {
      actorId: {
        type: m.Schema.Types.ObjectId,
        ref: "IdentityUser",
        default: null,
        index: true,
      },
      targetUserId: {
        type: m.Schema.Types.ObjectId,
        ref: "IdentityUser",
        default: null,
        index: true,
      },
      action: {
        type: String,
        required: true,
        index: true,
      },
      appCode: {
        type: String,
        uppercase: true,
        default: "IDENTITY",
      },
      metadata: {
        type: m.Schema.Types.Mixed,
        default: {},
      },
      ip: {
        type: String,
        default: "",
      },
    },
    {
      timestamps: true,
      collection: "identity_audit_logs",
    }
  );

  schema.index({ createdAt: -1 });
  return schema;
}

const IdentityAuditLogSchema = buildIdentityAuditLogSchema(mongoose);

function getIdentityAuditLogModel() {
  const conn = getIdentityConnection();
  return (
    conn.models.IdentityAuditLog ||
    conn.model(
      "IdentityAuditLog",
      buildIdentityAuditLogSchema(conn.base || mongoose)
    )
  );
}

module.exports = {
  IdentityAuditLogSchema,
  getIdentityAuditLogModel,
};
