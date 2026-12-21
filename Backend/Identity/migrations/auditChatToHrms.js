require("dotenv").config();
const mongoose = require("mongoose");
const { connectHrmsIdentityDB } = require("../config/identityDb");
const {
  getHrmsEmployeeModel,
  getHrmsSuperAdminModel,
} = require("../models/HrmsModels");
const { getUserApplicationAccessModel } = require("../models/UserApplicationAccess");
const { ensureDefaultApplications } = require("../services/adminService");

const isApply = process.argv.includes("--apply");

async function run() {
  await connectHrmsIdentityDB();
  const uri = process.env.CHAT_MONGO_URI || process.env.MONGO_URL || process.env.MONGO_URI;
  const chatConn = await mongoose
    .createConnection(uri, {
      dbName: process.env.CHAT_DB_NAME || "chatApp",
      serverSelectionTimeoutMS: 10000,
    })
    .asPromise();

  const SuperAdmin = getHrmsSuperAdminModel();
  const Employee = getHrmsEmployeeModel();
  const UserApplicationAccess = getUserApplicationAccessModel();

  const superAdmins = await SuperAdmin.find({}).lean();
  const employees = await Employee.find({}).lean();
  const chatUsers = await chatConn.db.collection("users").find({}).toArray();

  const hrmsByEmail = new Map();
  for (const sa of superAdmins) {
    if (sa.email) hrmsByEmail.set(sa.email.trim().toLowerCase(), { type: "SuperAdmin", doc: sa });
  }
  for (const emp of employees) {
    if (emp.email) {
      const key = emp.email.trim().toLowerCase();
      if (!hrmsByEmail.has(key)) hrmsByEmail.set(key, { type: "Employee", doc: emp });
    }
  }

  const matched = [];
  const chatOnly = [];

  if (isApply) {
    await ensureDefaultApplications();
  }

  for (const cu of chatUsers) {
    const email = cu.email ? cu.email.trim().toLowerCase() : "";
    const match = email ? hrmsByEmail.get(email) : null;
    if (!match) {
      chatOnly.push({ chatId: String(cu._id), username: cu.username, email, chatRole: cu.role });
      continue;
    }

    const chatRole = cu.role === "admin" ? "admin" : "user";
    matched.push({
      chatId: String(cu._id),
      username: cu.username,
      email,
      hrmsType: match.type,
      hrmsId: String(match.doc._id),
      chatRole,
    });

    if (isApply) {
      await UserApplicationAccess.updateOne(
        { subjectId: match.doc._id, appCode: "CHAT" },
        {
          $set: {
            subjectType: match.type,
            roleCode: chatRole,
            status: match.doc.status === "Inactive" ? "revoked" : "active",
          },
        },
        { upsert: true }
      );
      await chatConn.db.collection("users").updateOne(
        { _id: cu._id },
        { $set: { hrmsIdentityId: match.doc._id, hrmsIdentityType: match.type } }
      );
    }
  }

  console.log(
    JSON.stringify(
      {
        mode: isApply ? "APPLY" : "DRY_RUN",
        hrmsSuperAdmins: superAdmins.length,
        hrmsEmployees: employees.length,
        chatUsers: chatUsers.length,
        matchedCount: matched.length,
        chatOnlyCount: chatOnly.length,
        chatOnlyUsers: chatOnly,
      },
      null,
      2
    )
  );

  await chatConn.close();
  process.exit(0);
}

run().catch((err) => {
  console.error("Chat-to-HRMS audit failed:", err.message);
  process.exit(1);
});
