const {
  setHrmsIdentityConnection,
  getHrmsIdentityConnection,
  connectHrmsIdentityDB,
  disconnectHrmsIdentityDB,
  getHrmsDbName,
} = require("./config/identityDb");
const {
  getHrmsEmployeeModel,
  getHrmsSuperAdminModel,
  getHrmsRoleModel,
} = require("./models/HrmsModels");
const { getApplicationModel } = require("./models/Application");
const { getUserApplicationAccessModel } = require("./models/UserApplicationAccess");
const { getIdentityAuditLogModel } = require("./models/IdentityAuditLog");
const tokenService = require("./services/tokenService");
const authService = require("./services/authService");
const adminService = require("./services/adminService");
const chatRolePolicy = require("./services/chatRolePolicy");
const centralAuth = require("./middleware/centralAuth");
const identityRoutes = require("./routes/identityRoutes");

module.exports = {
  setHrmsIdentityConnection,
  getHrmsIdentityConnection,
  connectHrmsIdentityDB,
  disconnectHrmsIdentityDB,
  getHrmsDbName,
  getIdentityConnection: getHrmsIdentityConnection,
  connectIdentityDB: connectHrmsIdentityDB,
  getIdentityDbName: getHrmsDbName,
  getHrmsEmployeeModel,
  getHrmsSuperAdminModel,
  getHrmsRoleModel,
  getApplicationModel,
  getUserApplicationAccessModel,
  getIdentityAuditLogModel,
  tokenService,
  authService,
  adminService,
  chatRolePolicy,
  centralAuth,
  identityRoutes,
};
