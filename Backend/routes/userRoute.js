const {register, login, getAllUsers, logOut, updateUserDetails, fetchingCurrentUserDetails, allUsers, updateUserStatus, getAdminUsers, updateUserDiagnosticsPermission} = require("../controllers/userController")
const { verifyToken, requireSuperAdmin, requirePermission } = require("../middleware/authMiddleware")
const { loginRateLimiter } = require("../middleware/rateLimitMiddleware")
const router = require("express").Router();

router.post("/register", register);
router.post("/login", loginRateLimiter, login);
router.post("/updateUserDetails/:id", verifyToken, requirePermission("chat:read"), updateUserDetails);
router.put("/status/:userId", verifyToken, requirePermission("chat:read"), updateUserStatus);
router.get("/fetchingCurrentUserDetails/:id", verifyToken, requirePermission("chat:read"), fetchingCurrentUserDetails);
router.get("/allusers/:id", verifyToken, requirePermission("chat:read"), getAllUsers);
router.get("/logoutRoute/:id", verifyToken, logOut)
router.get("/getUsers", verifyToken, requireSuperAdmin, allUsers)
router.get("/admin/users", verifyToken, requireSuperAdmin, getAdminUsers)
router.put("/admin/users/:userId/diagnostics", verifyToken, requireSuperAdmin, updateUserDiagnosticsPermission)

module.exports = router