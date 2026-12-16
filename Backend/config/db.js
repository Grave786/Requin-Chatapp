const mongoose = require("mongoose");
const dns = require("dns");
require("dotenv").config();

try {
  dns.setServers(["8.8.8.8", "8.8.4.4"]);
} catch (e) {
  // Ignore if DNS servers cannot be overridden
}

let sharedConnection = null;
let hrmsDbInstance = null;
let chatDbInstance = null;

function getSharedConnection() {
  if (sharedConnection) {
    return sharedConnection;
  }

  const uri = process.env.MONGO_URL;
  if (!uri) {
    throw new Error("MONGO_URL is not set in environment.");
  }

  sharedConnection = mongoose.createConnection(uri, {
    serverSelectionTimeoutMS: 10000,
  });

  sharedConnection.on("error", (err) => {
    console.error("MongoDB runtime connection error:", err.message);
  });

  sharedConnection.on("disconnected", () => {
    console.warn("MongoDB disconnected.");
  });

  return sharedConnection;
}

function getHrmsDB() {
  if (!hrmsDbInstance) {
    const dbName = process.env.HRMS_DB_NAME || "HRMS";
    hrmsDbInstance = getSharedConnection().useDb(dbName, { useCache: true });
  }
  return hrmsDbInstance;
}

function getChatDB() {
  if (!chatDbInstance) {
    const dbName = process.env.CHAT_DB_NAME || "chatApp";
    chatDbInstance = getSharedConnection().useDb(dbName, { useCache: true });
  }
  return chatDbInstance;
}

async function connectDB() {
  const conn = getSharedConnection();
  await conn.asPromise();
  const hrmsDB = getHrmsDB();
  const chatDB = getChatDB();
  console.log(
    `MongoDB Connected Successfully (HRMS: ${hrmsDB.name}, Chat: ${chatDB.name})`
  );
  return { connection: conn, hrmsDB, chatDB };
}

async function disconnectDB() {
  if (sharedConnection) {
    await sharedConnection.close();
    sharedConnection = null;
    hrmsDbInstance = null;
    chatDbInstance = null;
  }
}

module.exports = {
  getSharedConnection,
  getHrmsDB,
  getChatDB,
  connectDB,
  disconnectDB,
  get hrmsDB() {
    return getHrmsDB();
  },
  get chatDB() {
    return getChatDB();
  },
};
