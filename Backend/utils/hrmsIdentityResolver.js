const mongoose = require("mongoose");
const { getHrmsDB } = require("../config/db");
const {
  getHrmsEmployeeModel,
  getHrmsSuperAdminModel,
  getHrmsRoleModel,
  getUserApplicationAccessModel,
  tokenService,
} = require("../../../Requin-Office-Identity");

const LOOKUP_TTL_MS = 10 * 60 * 1000;
const USER_PROFILE_TTL_MS = 60 * 1000;
const MAX_USER_CACHE_SIZE = 2000;
const HRMS_USER_PROJECTION = {
  _id: 1,
  first_name: 1,
  last_name: 1,
  name: 1,
  email: 1,
  avatar: 1,
  designation: 1,
  role_id: 1,
  dept_id: 1,
  emp_id: 1,
  org_id: 1,
  status: 1,
  role: 1,
};

let departmentMap = new Map();
let roleMap = new Map();
let lookupsExpiresAt = 0;
let inFlightLookup = null;
const userProfileCache = new Map();

function getCachedProfile(id) {
  const key = String(id);
  const entry = userProfileCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    userProfileCache.delete(key);
    return null;
  }
  return entry.user;
}

function setCachedProfile(id, user) {
  if (!id || !user) return;
  if (userProfileCache.size >= MAX_USER_CACHE_SIZE) {
    const oldestKey = userProfileCache.keys().next().value;
    if (oldestKey) userProfileCache.delete(oldestKey);
  }
  userProfileCache.set(String(id), {
    user,
    expiresAt: Date.now() + USER_PROFILE_TTL_MS,
  });
}

function invalidateHrmsUserCache(id) {
  if (!id) {
    userProfileCache.clear();
    return;
  }
  userProfileCache.delete(String(id));
}

async function ensureLookups() {
  if (Date.now() < lookupsExpiresAt) {
    return;
  }
  if (inFlightLookup) {
    return inFlightLookup;
  }

  inFlightLookup = (async () => {
    try {
      const hrmsDB = getHrmsDB();
      const Role = getHrmsRoleModel();
      const [depts, roles] = await Promise.all([
        hrmsDB
          .collection("departments")
          .find({}, { projection: { _id: 1, dept_name: 1 } })
          .toArray(),
        Role.find({}, { _id: 1, role_name: 1 }).lean(),
      ]);

      const nextDepts = new Map();
      for (const d of depts || []) {
        if (d?._id && d?.dept_name) {
          nextDepts.set(String(d._id), String(d.dept_name));
        }
      }

      const nextRoles = new Map();
      for (const r of roles || []) {
        if (r?._id && r?.role_name) {
          nextRoles.set(String(r._id), String(r.role_name));
        }
      }

      departmentMap = nextDepts;
      roleMap = nextRoles;
      lookupsExpiresAt = Date.now() + LOOKUP_TTL_MS;
    } catch (error) {
      // Keep existing cached maps (or empty ones) and never throw
    } finally {
      inFlightLookup = null;
    }
  })();

  return inFlightLookup;
}

function buildDisplayName(doc) {
  if (!doc) return "Unknown User";
  const fullName = `${doc.first_name || ""} ${doc.last_name || ""}`.trim();
  return (
    doc.name ||
    fullName ||
    (doc.email ? String(doc.email).split("@")[0] : "Unknown User")
  );
}

function resolveChatRole(doc, subjectType, accessDoc) {
  if (subjectType === "SuperAdmin" && doc?.role === "superadmin") {
    return "admin";
  }
  if (accessDoc?.status === "active") {
    return accessDoc.roleCode === "admin" || accessDoc.roleCode === "super_admin"
      ? "admin"
      : "user";
  }
  return "user";
}

function toNormalizedChatUser(doc, subjectType, accessDoc = null) {
  if (!doc) return null;
  const email = doc.email ? String(doc.email).toLowerCase() : "";
  const department = doc.dept_id
    ? departmentMap.get(String(doc.dept_id)) || ""
    : "";
  const roleName = doc.role_id ? roleMap.get(String(doc.role_id)) || "" : "";
  const designation = doc.designation || roleName;

  return {
    _id: doc._id,
    username: buildDisplayName(doc),
    email,
    firstName: doc.first_name || "",
    lastName: doc.last_name || "",
    profilePicture: doc.avatar || "",
    designation,
    roleName,
    employeeId: doc.emp_id || "",
    department,
    orgId: doc.org_id ? String(doc.org_id) : "",
    role: resolveChatRole(doc, subjectType, accessDoc),
    status: doc.status || "Active",
    subjectType,
    messages: [],
  };
}

async function findHrmsUserById(id) {
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return null;
  const cached = getCachedProfile(id);
  if (cached) return cached;

  await ensureLookups();

  const SuperAdmin = getHrmsSuperAdminModel();
  const Employee = getHrmsEmployeeModel();
  const UserApplicationAccess = getUserApplicationAccessModel();

  const [sa, emp, access] = await Promise.all([
    SuperAdmin.findById(id, HRMS_USER_PROJECTION).lean(),
    Employee.findById(id, HRMS_USER_PROJECTION).lean(),
    UserApplicationAccess.findOne({ subjectId: id, appCode: "CHAT" }, { subjectId: 1, status: 1, roleCode: 1 }).lean(),
  ]);

  let normalized = null;
  if (sa) normalized = toNormalizedChatUser(sa, "SuperAdmin", access);
  else if (emp) normalized = toNormalizedChatUser(emp, "Employee", access);
  if (normalized) setCachedProfile(id, normalized);
  return normalized;
}

async function findHrmsUsersByIds(ids = []) {
  const validIds = [
    ...new Set(
      ids
        .map((id) => (id && id._id ? String(id._id) : id ? String(id) : null))
        .filter((id) => id && mongoose.Types.ObjectId.isValid(id))
    ),
  ];

  const map = new Map();
  if (validIds.length === 0) return map;

  const missingIds = [];
  for (const id of validIds) {
    const cached = getCachedProfile(id);
    if (cached) {
      map.set(id, cached);
    } else {
      missingIds.push(id);
    }
  }

  if (missingIds.length === 0) return map;

  await ensureLookups();

  const objectIds = missingIds.map((id) => new mongoose.Types.ObjectId(id));
  const SuperAdmin = getHrmsSuperAdminModel();
  const Employee = getHrmsEmployeeModel();
  const UserApplicationAccess = getUserApplicationAccessModel();

  const [superAdmins, employees, accesses] = await Promise.all([
    SuperAdmin.find({ _id: { $in: objectIds } }, HRMS_USER_PROJECTION).lean(),
    Employee.find({ _id: { $in: objectIds } }, HRMS_USER_PROJECTION).lean(),
    UserApplicationAccess.find(
      {
        subjectId: { $in: objectIds },
        appCode: "CHAT",
      },
      { subjectId: 1, status: 1, roleCode: 1 }
    ).lean(),
  ]);

  const accessMap = new Map(accesses.map((a) => [String(a.subjectId), a]));
  for (const sa of superAdmins) {
    const normalized = toNormalizedChatUser(sa, "SuperAdmin", accessMap.get(String(sa._id)));
    setCachedProfile(sa._id, normalized);
    map.set(String(sa._id), normalized);
  }
  for (const emp of employees) {
    const normalized = toNormalizedChatUser(emp, "Employee", accessMap.get(String(emp._id)));
    setCachedProfile(emp._id, normalized);
    map.set(String(emp._id), normalized);
  }

  return map;
}

async function listAuthorizedChatUsers({
  excludeId = null,
  search = "",
  orgId = "",
  isGlobalSuper = false,
  page = null,
  limit = null,
} = {}) {
  await ensureLookups();
  const SuperAdmin = getHrmsSuperAdminModel();
  const Employee = getHrmsEmployeeModel();
  const UserApplicationAccess = getUserApplicationAccessModel();

  const [chatAccesses, globalSuperAdmins] = await Promise.all([
    UserApplicationAccess.find(
      { appCode: "CHAT", status: "active" },
      { subjectId: 1, status: 1, roleCode: 1 }
    ).lean(),
    SuperAdmin.find(
      { role: "superadmin", status: { $ne: "Inactive" } },
      HRMS_USER_PROJECTION
    ).lean(),
  ]);

  const accessBySubject = new Map(
    chatAccesses.map((a) => [String(a.subjectId), a])
  );

  const accessIds = chatAccesses
    .map((a) => a.subjectId)
    .filter((id) => !excludeId || String(id) !== String(excludeId));

  const orgFilter = !isGlobalSuper && orgId ? { org_id: orgId } : {};

  const [employees, accessSuperAdmins] = await Promise.all([
    accessIds.length > 0
      ? Employee.find(
          {
            _id: { $in: accessIds },
            status: { $ne: "Inactive" },
            ...orgFilter,
          },
          HRMS_USER_PROJECTION
        ).lean()
      : [],
    accessIds.length > 0
      ? SuperAdmin.find(
          {
            _id: { $in: accessIds },
            status: { $ne: "Inactive" },
            ...orgFilter,
          },
          HRMS_USER_PROJECTION
        ).lean()
      : [],
  ]);

  const byId = new Map();
  for (const sa of globalSuperAdmins) {
    if (excludeId && String(sa._id) === String(excludeId)) continue;
    if (!isGlobalSuper && orgId && sa.org_id && String(sa.org_id) !== String(orgId)) {
      continue;
    }
    const normalized = toNormalizedChatUser(sa, "SuperAdmin", accessBySubject.get(String(sa._id)));
    setCachedProfile(sa._id, normalized);
    byId.set(String(sa._id), normalized);
  }
  for (const sa of accessSuperAdmins) {
    if (excludeId && String(sa._id) === String(excludeId)) continue;
    const normalized = toNormalizedChatUser(sa, "SuperAdmin", accessBySubject.get(String(sa._id)));
    setCachedProfile(sa._id, normalized);
    byId.set(String(sa._id), normalized);
  }
  for (const emp of employees) {
    if (!tokenService.isSubjectActive(emp, "Employee")) continue;
    const normalized = toNormalizedChatUser(emp, "Employee", accessBySubject.get(String(emp._id)));
    setCachedProfile(emp._id, normalized);
    byId.set(String(emp._id), normalized);
  }

  let users = Array.from(byId.values());
  if (search && String(search).trim()) {
    const q = String(search).trim().toLowerCase();
    users = users.filter(
      (u) =>
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.firstName.toLowerCase().includes(q) ||
        u.lastName.toLowerCase().includes(q)
    );
  }

  users.sort((a, b) => a.username.localeCompare(b.username));

  if (limit !== null && limit !== undefined) {
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
    const safePage = Math.max(1, Number(page) || 1);
    const total = users.length;
    const start = (safePage - 1) * safeLimit;
    const pagedUsers = users.slice(start, start + safeLimit);
    return {
      users: pagedUsers,
      total,
      page: safePage,
      limit: safeLimit,
      hasMore: start + pagedUsers.length < total,
    };
  }

  return users;
}

function legacyFallbackUser(id) {
  return {
    _id: id,
    username: "Former User",
    email: "",
    profilePicture: "",
  };
}

async function hydrateDocsWithHrmsUsers(docs, fieldPaths = []) {
  const isArray = Array.isArray(docs);
  const items = (isArray ? docs : [docs]).filter(Boolean).map((d) =>
    typeof d.toObject === "function" ? d.toObject() : { ...d }
  );

  const ids = [];
  for (const item of items) {
    for (const path of fieldPaths) {
      if (path === "users.userId" && Array.isArray(item.users)) {
        item.users.forEach((u) => u?.userId && ids.push(u.userId));
      } else if (path === "participants.user" && Array.isArray(item.participants)) {
        item.participants.forEach((p) => p?.user && ids.push(p.user));
      } else if (path === "members.user" && Array.isArray(item.members)) {
        item.members.forEach((m) => m?.user && ids.push(m.user));
      } else if (item[path]) {
        ids.push(item[path]);
      }
    }
  }

  const userMap = await findHrmsUsersByIds(ids);

  const resolve = (val) => {
    if (!val) return val;
    const idStr = val._id ? String(val._id) : String(val);
    return userMap.get(idStr) || legacyFallbackUser(val);
  };

  for (const item of items) {
    for (const path of fieldPaths) {
      if (path === "users.userId" && Array.isArray(item.users)) {
        item.users = item.users.map((u) => ({
          ...u,
          userId: u?.userId ? resolve(u.userId) : u?.userId,
        }));
      } else if (path === "participants.user" && Array.isArray(item.participants)) {
        item.participants = item.participants.map((p) => ({
          ...p,
          user: p?.user ? resolve(p.user) : p?.user,
        }));
      } else if (path === "members.user" && Array.isArray(item.members)) {
        item.members = item.members.map((m) => ({
          ...m,
          user: m?.user ? resolve(m.user) : m?.user,
        }));
      } else if (item[path]) {
        item[path] = resolve(item[path]);
      }
    }
  }

  return isArray ? items : items[0];
}

async function assertUsersInOrg(userIds, orgId, isGlobalSuper = false) {
  const userMap = await findHrmsUsersByIds(userIds);
  if (isGlobalSuper || !orgId) {
    return { ok: true, userMap, mismatchedIds: [] };
  }
  const mismatchedIds = [];
  for (const id of userIds || []) {
    const u = userMap.get(String(id));
    if (u && u.orgId && u.orgId !== String(orgId)) {
      mismatchedIds.push(String(id));
    }
  }
  return { ok: mismatchedIds.length === 0, userMap, mismatchedIds };
}

module.exports = {
  buildDisplayName,
  toNormalizedChatUser,
  findHrmsUserById,
  findHrmsUsersByIds,
  listAuthorizedChatUsers,
  hydrateDocsWithHrmsUsers,
  assertUsersInOrg,
  invalidateHrmsUserCache,
};
