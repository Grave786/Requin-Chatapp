const {register, login, getAllUsers, logOut, updateUserDetails, fetchingCurrentUserDetails, allUsers, updateUserStatus, getAdminUsers} = require("../controllers/userController")
const { verifyToken, requireChatAdmin, requirePermission } = require("../middleware/authMiddleware")
const { loginRateLimiter } = require("../middleware/rateLimitMiddleware")
const router = require("express").Router();

router.post("/register", register);
router.post("/login", loginRateLimiter, login);
router.post("/updateUserDetails/:id", verifyToken, requirePermission("chat:read"), updateUserDetails);
router.put("/status/:userId", verifyToken, requirePermission("chat:read"), updateUserStatus);
router.get("/fetchingCurrentUserDetails/:id", verifyToken, requirePermission("chat:read"), fetchingCurrentUserDetails);
router.get("/allusers/:id", verifyToken, requirePermission("chat:read"), getAllUsers);
router.get("/logoutRoute/:id", verifyToken, logOut)
router.get("/getUsers", verifyToken, requireChatAdmin, requirePermission("chat:users:view"), allUsers)
router.get("/admin/users", verifyToken, requireChatAdmin, getAdminUsers)

module.exports = router