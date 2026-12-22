// Static icon map for Requin-Convo/assets/icons/
// Currently no custom PNG/SVG icon assets exist in assets/icons/,
// so screens fall back to Ionicons ("people-outline" for group, "megaphone-outline" for channel).
const ICONS = {};

export function getTypeIcon(type) {
  const key = String(type || "").trim().toLowerCase();
  return ICONS[key] || null;
}

export default ICONS;
