import apiClient from "./client";

export async function registerDeviceApi({
  token,
  deviceId,
  platform = "android",
  appVersion = "",
  capabilities,
} = {}) {
  const res = await apiClient.post("/api/devices/register", {
    token,
    deviceId,
    platform,
    appVersion,
    ...(capabilities ? { capabilities } : {}),
  });
  return res.data;
}

export async function unregisterDeviceApi({ token } = {}) {
  if (!token) return;
  await apiClient.delete("/api/devices/unregister", {
    data: { token },
  });
}

export async function getDevicePrefsApi(deviceId) {
  const res = await apiClient.get("/api/devices/prefs", {
    params: { deviceId },
  });
  return res.data?.prefs || {
    messages: true,
    calls: true,
    showPreview: true,
  };
}

export async function updateDevicePrefsApi({ deviceId, prefs } = {}) {
  const res = await apiClient.put("/api/devices/prefs", {
    deviceId,
    prefs,
  });
  return res.data?.prefs || prefs;
}

export async function getDeviceStatusApi(deviceId) {
  const res = await apiClient.get("/api/devices/status", {
    params: deviceId ? { deviceId } : {},
  });
  return res.data || null;
}

export async function sendTestPushApi({
  deviceId,
  delaySec = 8,
  type = "message",
  testId = "",
} = {}) {
  const res = await apiClient.post("/api/devices/test-push", {
    ...(deviceId ? { deviceId } : {}),
    delaySec,
    type,
    ...(testId ? { testId } : {}),
  });
  return res.data || null;
}

export async function getAdminPushSummaryApi({ limit = 50, cursor = "" } = {}) {
  const res = await apiClient.get("/api/devices/admin/summary", {
    params: { limit, ...(cursor ? { cursor } : {}) },
  });
  return res.data || null;
}

export async function sendAdminTestPushApi({ userId } = {}) {
  const res = await apiClient.post("/api/devices/admin/test-push", {
    userId,
  });
  return res.data || null;
}
