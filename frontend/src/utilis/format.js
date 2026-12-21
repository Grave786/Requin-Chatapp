export function isRawId(value) {
  return typeof value === "string" && /^[a-f0-9]{24}$/i.test(value.trim());
}

export function cleanValue(value) {
  if (value === null || value === undefined || typeof value === "object") {
    return "";
  }
  const str = String(value).trim();
  if (!str || isRawId(str)) {
    return "";
  }
  return str;
}

export function prettyRole(role) {
  const str = cleanValue(role);
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function fullName(user) {
  if (!user) return "";
  const combined = [user.firstName, user.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();
  if (combined) return combined;
  return cleanValue(user.username) || user.username || "";
}

export function jobRole(user) {
  return cleanValue(user?.roleName) || cleanValue(user?.designation);
}

export function isSuperAdmin(user) {
  if (!user || typeof user !== "object") return false;
  return (
    user.globalRole === "super_admin" ||
    user.appRole === "super_admin"
  );
}
