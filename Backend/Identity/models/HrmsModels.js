const mongoose = require("mongoose");
const { getHrmsIdentityConnection } = require("../config/identityDb");

function buildHrmsEmployeeSchema(m) {
  return new m.Schema(
    {
      emp_id: { type: String },
      avatar: { type: String, default: "" },
      name: { type: String },
      first_name: { type: String },
      last_name: { type: String },
      email: { type: String, required: true, unique: true },
      password: { type: String, required: true, select: false },
      previewPassword: { type: String, select: false },
      phone: { type: String },
      org_id: { type: String },
      dept_id: { type: String },
      role_id: { type: m.Schema.Types.ObjectId, ref: "Role" },
      additional_permissions: { type: [String], default: [] },
      blocked_permissions: { type: [String], default: [] },
      status: {
        type: String,
        enum: ["Active", "Inactive", "On Notice Period"],
        default: "Active",
      },
      resignation_date: { type: Date },
      tokenVersion: { type: Number, default: 0 },
    },
    { collection: "employees", strict: false }
  );
}

function buildHrmsSuperAdminSchema(m) {
  return new m.Schema(
    {
      emp_id: { type: String },
      avatar: { type: String, default: "" },
      name: { type: String },
      first_name: { type: String },
      last_name: { type: String },
      email: { type: String, required: true, unique: true },
      password: { type: String, required: true, select: false },
      previewPassword: { type: String, select: false },
      phone: { type: String },
      role: { type: String, enum: ["superadmin", "admin"], default: "admin" },
      status: { type: String, enum: ["Active", "Inactive"], default: "Active" },
      org_id: { type: String },
      tokenVersion: { type: Number, default: 0 },
    },
    { collection: "superadmins", strict: false }
  );
}

function buildHrmsRoleSchema(m) {
  return new m.Schema(
    {
      role_id: { type: String },
      role_name: { type: String, required: true },
      org_id: { type: String },
      permissions: { type: [String], default: [] },
    },
    { collection: "roles", strict: false }
  );
}

const HrmsEmployeeSchema = buildHrmsEmployeeSchema(mongoose);
const HrmsSuperAdminSchema = buildHrmsSuperAdminSchema(mongoose);
const HrmsRoleSchema = buildHrmsRoleSchema(mongoose);

function getHrmsEmployeeModel() {
  const conn = getHrmsIdentityConnection();
  return (
    conn.models.Employee ||
    conn.model("Employee", buildHrmsEmployeeSchema(conn.base || mongoose))
  );
}

function getHrmsSuperAdminModel() {
  const conn = getHrmsIdentityConnection();
  return (
    conn.models.SuperAdmin ||
    conn.model("SuperAdmin", buildHrmsSuperAdminSchema(conn.base || mongoose))
  );
}

function getHrmsRoleModel() {
  const conn = getHrmsIdentityConnection();
  return (
    conn.models.Role ||
    conn.model("Role", buildHrmsRoleSchema(conn.base || mongoose))
  );
}

module.exports = {
  getHrmsEmployeeModel,
  getHrmsSuperAdminModel,
  getHrmsRoleModel,
};
