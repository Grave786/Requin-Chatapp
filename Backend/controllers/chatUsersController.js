const mongoose = require("mongoose");
const { findHrmsUserById } = require("../utils/hrmsIdentityResolver");

const getChatUserProfile = async (req, res) => {
  try {
    const userId = String(req.params.userId || "").trim();
    if (!userId || !mongoose.isValidObjectId(userId)) {
      return res.status(404).json({ status: false, msg: "User not found" });
    }

    const requesterOrgId = String(req.identity?.orgId || "").trim();
    const isGlobalSuper = req.identity?.globalRole === "super_admin";

    const target = await findHrmsUserById(userId);
    if (!target) {
      return res.status(404).json({ status: false, msg: "User not found" });
    }

    const targetOrgId = String(target.orgId || "").trim();
    if (!isGlobalSuper) {
      if (!requesterOrgId || !targetOrgId || targetOrgId !== requesterOrgId) {
        return res.status(404).json({ status: false, msg: "User not found" });
      }
    }

    const profile = {
      id: String(target._id),
      name: String(target.username || ""),
      isActive: String(target.status || "").toLowerCase() === "active",
    };

    if (target.profilePicture) profile.avatar = String(target.profilePicture);
    const roleVal = target.roleName || target.role;
    if (roleVal) profile.role = String(roleVal);
    if (target.department) profile.department = String(target.department);
    if (target.designation) profile.designation = String(target.designation);
    if (target.email) profile.email = String(target.email);

    return res.status(200).json(profile);
  } catch {
    return res.status(500).json({ status: false, msg: "Failed to load profile" });
  }
};

module.exports = {
  getChatUserProfile,
};
