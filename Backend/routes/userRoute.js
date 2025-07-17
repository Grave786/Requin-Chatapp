const {register, login, getAllUsers, logOut, updateUserDetails, fetchingCurrentUserDetails, allUsers} = require("../controllers/userController")
const router = require("express").Router();

router.post("/register", register);
router.post("/login",login);
router.post("/updateUserDetails/:id",updateUserDetails);
router.get("/fetchingCurrentUserDetails/:id",fetchingCurrentUserDetails);
router.get("/allusers/:id", getAllUsers);
router.get("/logoutRoute/:id",logOut)
router.get("/getUsers",allUsers)

module.exports = router