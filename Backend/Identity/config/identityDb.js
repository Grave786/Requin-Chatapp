const mongoose = require("mongoose");
const dns = require("dns");

try {
  dns.setServers(["8.8.8.8", "8.8.4.4"]);
} catch (e) {
  // Ignore if DNS servers cannot be overridden
}

let hrmsIdentityConnection = null;

function getHrmsUri() {
  return process.env.MONGO_URL || process.env.MONGO_URI;
}

function getHrmsDbName() {
  return process.env.HRMS_DB_NAME || "HRMS";
}

function setHrmsIdentityConnection(connOrDb) {
  hrmsIdentityConnection = connOrDb;
  return hrmsIdentityConnection;
}

function getHrmsIdentityConnection() {
  if (hrmsIdentityConnection) {
    return hrmsIdentityConnection;
  }

  const uri = getHrmsUri();
  if (!uri) {
    throw new Error("MongoDB URI missing: set MONGO_URL");
  }

  const dbName = getHrmsDbName();
  const baseConn = mongoose.createConnection(uri, {
    serverSelectionTimeoutMS: 10000,
  });
  hrmsIdentityConnection = baseConn.useDb(dbName, { useCache: true });

  baseConn.on("connected", () => {
    console.log(`HRMS Central Identity DB connected (${dbName})`);
  });

  baseConn.on("error", (err) => {
    console.error("HRMS Central Identity DB error:", err.message);
  });

  return hrmsIdentityConnection;
}

async function connectHrmsIdentityDB() {
  const conn = getHrmsIdentityConnection();
  await conn.asPromise();
  return conn;
}

async function disconnectHrmsIdentityDB() {
  if (hrmsIdentityConnection) {
    await hrmsIdentityConnection.close();
    hrmsIdentityConnection = null;
  }
}

module.exports = {
  setHrmsIdentityConnection,
  getHrmsIdentityConnection,
  connectHrmsIdentityDB,
  disconnectHrmsIdentityDB,
  getHrmsDbName,
  getIdentityConnection: getHrmsIdentityConnection,
  connectIdentityDB: connectHrmsIdentityDB,
  getIdentityDbName: getHrmsDbName,
};
