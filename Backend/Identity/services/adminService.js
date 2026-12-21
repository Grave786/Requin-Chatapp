const {
  getHrmsEmployeeModel,
  getHrmsSuperAdminModel,
} = require("../models/HrmsModels");
const { getApplicationModel } = require("../models/Application");
const { getUserApplicationAccessModel } = require("../models/UserApplicationAccess");
const { getIdentityAuditLogModel } = require("../models/IdentityAuditLog");
const { sanitizeSubject } = require("./authService");
const { writeAuditLog } = require("./auditService");

async function ensureDefaultApplications() {
  const Application = getApplicationModel();
  const apps = [
    { appCode: "HRMS", appName: "Requin HRMS", status: "active" },
    { appCode: "CHAT", appName: "Requin Chat", status: "active" },
  ];
  for (const app of apps) {
    await Application.updateOne(
      { appCode: app.appCode },
      { $setOnInsert: app },
      { upsert: true }
    );
  }
}

async function setAccountStatus({
  targetSubjectId,
  targetSubjectType = "Employee",
  status,
  actorId,
  ip = "",
}) {
  if (!["Active", "Inactive"].includes(status)) {
    const err = new Error("Status must be 'Active' or 'Inactive'");
    err.statusCode = 400;
    throw err;
  }

  const Model =
    targetSubjectType === "SuperAdmin"
      ? getHrmsSuperAdminModel()
      : getHrmsEmployeeModel();
  const subject = await Model.findById(targetSubjectId);
  if (!subject) {
    const err = new Error("HRMS user not found");
    err.statusCode = 404;
    throw err;
  }

  const previousStatus = subject.status;
  subject.status = status;
  if (status !== "Active") {
    subject.tokenVersion = (subject.tokenVersion || 0) + 1;
  }
  await subject.save();

  await writeAuditLog({
    actorId,
    targetUserId: subject._id,
    action: "ACCOUNT_STATUS_CHANGED",
    appCode: "HRMS",
    metadata: { targetSubjectType, previousStatus, status },
    ip,
  });

  return sanitizeSubject(subject, targetSubjectType);
}

async function assignAppAccess({
  targetSubjectId,
  targetSubjectType = "Employee",
  appCode,
  roleCode,
  status = "active",
  permissions = [],
  blockedPermissions = [],
  actorId = null,
  ip = "",
}) {
  const normalizedApp = String(appCode || "").toUpperCase();
  const UserApplicationAccess = getUserApplicationAccessModel();
  const access = await UserApplicationAccess.findOneAndUpdate(
    { subjectId: targetSubjectId, appCode: normalizedApp },
    {
      $set: {
        subjectType: targetSubjectType,
        roleCode,
        status,
        permissions,
        blockedPermissions,
        assignedBy: actorId,
      },
    },
    { upsert: true, new: true }
  );

  if (status !== "active") {
    const Model =
      targetSubjectType === "SuperAdmin"
        ? getHrmsSuperAdminModel()
        : getHrmsEmployeeModel();
    await Model.findByIdAndUpdate(targetSubjectId, { $inc: { tokenVersion: 1 } });
  }

  await writeAuditLog({
    actorId,
    targetUserId: targetSubjectId,
    action: status === "active" ? "APP_ACCESS_GRANTED" : "APP_ACCESS_REVOKED",
    appCode: normalizedApp,
    metadata: { targetSubjectType, roleCode, status },
    ip,
  });

  return access;
}

async function listHrmsUsersWithAccess({ limit = 50, skip = 0 }) {
  const Employee = getHrmsEmployeeModel();
  const SuperAdmin = getHrmsSuperAdminModel();
  const UserApplicationAccess = getUserApplicationAccessModel();

  const [superAdmins, employees] = await Promise.all([
    SuperAdmin.find({}).sort({ createdAt: -1 }),
    Employee.find({}).sort({ createdAt: -1 }).skip(Number(skip)).limit(Number(limit)),
  ]);

  const combined = [
    ...superAdmins.map((sa) => sanitizeSubject(sa, "SuperAdmin")),
    ...employees.map((emp) => sanitizeSubject(emp, "Employee")),
  ];

  const ids = combined.map((u) => u._id);
  const accesses = await UserApplicationAccess.find({ subjectId: { $in: ids } });
  const bySubject = new Map();
  for (const acc of accesses) {
    const key = String(acc.subjectId);
    if (!bySubject.has(key)) bySubject.set(key, []);
    bySubject.get(key).push(acc);
  }

  return combined.map((u) => ({
    ...u,
    appAccess: bySubject.get(String(u._id)) || [],
  }));
}

async function listApplications() {
  const Application = getApplicationModel();
  return Application.find({}).sort({ appCode: 1 });
}

async function upsertApplication({ appCode, appName, status = "active", description = "" }) {
  const Application = getApplicationModel();
  return Application.findOneAndUpdate(
    { appCode: String(appCode).toUpperCase() },
    { $set: { appName, status, description } },
    { upsert: true, new: true }
  );
}

async function listAuditLogs({ limit = 100 }) {
  const IdentityAuditLog = getIdentityAuditLogModel();
  return IdentityAuditLog.find({}).sort({ createdAt: -1 }).limit(Number(limit));
}

module.exports = {
  ensureDefaultApplications,
  setAccountStatus,
  assignAppAccess,
  listHrmsUsersWithAccess,
  listApplications,
  upsertApplication,
  listAuditLogs,
};
