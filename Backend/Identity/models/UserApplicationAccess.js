const mongoose = require("mongoose");
const { getHrmsIdentityConnection } = require("../config/identityDb");

function buildUserApplicationAccessSchema(m) {
  const schema = new m.Schema(
    {
      subjectType: {
        type: String,
        enum: ["Employee", "SuperAdmin"],
        required: true,
      },
      subjectId: {
        type: m.Schema.Types.ObjectId,
        required: true,
        index: true,
      },
      appCode: {
        type: String,
        required: true,
        uppercase: true,
        trim: true,
      },
      roleCode: {
        type: String,
        required: true,
        trim: true,
      },
      status: {
        type: String,
        enum: ["active", "revoked"],
        default: "active",
        index: true,
      },
      permissions: {
        type: [String],
        default: [],
      },
      blockedPermissions: {
        type: [String],
        default: [],
      },
      assignedBy: {
        type: m.Schema.Types.ObjectId,
        default: null,
      },
    },
    {
      timestamps: true,
      collection: "user_application_access",
    }
  );

  schema.index({ subjectId: 1, appCode: 1 }, { unique: true });
  schema.index({ appCode: 1, status: 1 });
  return schema;
}

const UserApplicationAccessSchema = buildUserApplicationAccessSchema(mongoose);

function getUserApplicationAccessModel() {
  const conn = getHrmsIdentityConnection();
  return (
    conn.models.UserApplicationAccess ||
    conn.model(
      "UserApplicationAccess",
      buildUserApplicationAccessSchema(conn.base || mongoose)
    )
  );
}

module.exports = {
  UserApplicationAccessSchema,
  getUserApplicationAccessModel,
};
