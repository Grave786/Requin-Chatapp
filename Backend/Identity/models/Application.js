const mongoose = require("mongoose");
const { getIdentityConnection } = require("../config/identityDb");

function buildApplicationSchema(m) {
  return new m.Schema(
    {
      appCode: {
        type: String,
        required: true,
        unique: true,
        uppercase: true,
        trim: true,
      },
      appName: {
        type: String,
        required: true,
        trim: true,
      },
      status: {
        type: String,
        enum: ["active", "inactive"],
        default: "active",
        index: true,
      },
      description: {
        type: String,
        default: "",
      },
    },
    {
      timestamps: true,
      collection: "applications",
    }
  );
}

const ApplicationSchema = buildApplicationSchema(mongoose);

function getApplicationModel() {
  const conn = getIdentityConnection();
  return (
    conn.models.Application ||
    conn.model("Application", buildApplicationSchema(conn.base || mongoose))
  );
}

module.exports = {
  ApplicationSchema,
  getApplicationModel,
};
