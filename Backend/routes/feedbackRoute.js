const express = require("express");
const { verifyToken, requireSuperAdmin } = require("../middleware/authMiddleware");
const {
  submitFeedback,
  listFeedbackAdmin,
  updateFeedbackStatusAdmin,
} = require("../controllers/feedbackController");

const router = express.Router();

router.post("/", verifyToken, submitFeedback);
router.get("/admin", verifyToken, requireSuperAdmin, listFeedbackAdmin);
router.patch(
  "/admin/:id/status",
  verifyToken,
  requireSuperAdmin,
  updateFeedbackStatusAdmin
);

module.exports = router;
