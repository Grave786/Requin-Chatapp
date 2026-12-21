require("dotenv").config();
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const { connectHrmsIdentityDB, getHrmsDbName } = require("./config/identityDb");
const { ensureDefaultApplications } = require("./services/adminService");
const identityRoutes = require("./routes/identityRoutes");

const app = express();
const PORT = process.env.IDENTITY_PORT || process.env.PORT || 5050;

const allowedOrigins = (
  process.env.CORS_ORIGINS ||
  "http://localhost:3000,http://localhost:3001,http://localhost:5173,http://127.0.0.1:5173"
)
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json());
app.use(cookieParser());

app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    service: "Requin-Office-Identity (HRMS-backed)",
    database: getHrmsDbName(),
  });
});

app.use("/api/identity", identityRoutes);

async function startIdentityServer() {
  await connectHrmsIdentityDB();
  await ensureDefaultApplications();
  app.listen(PORT, () => {
    console.log(`Requin-Office-Identity running on port ${PORT}`);
  });
}

if (require.main === module) {
  startIdentityServer().catch((err) => {
    console.error("Failed to start Requin-Office-Identity:", err.message);
    process.exit(1);
  });
}

module.exports = { app, startIdentityServer };
