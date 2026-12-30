const isDevMode = typeof __DEV__ !== "undefined" && __DEV__;
const rawEnvUrl = (process.env.EXPO_PUBLIC_API_URL || "").trim();
// Fallback to production backend URL in release builds if EXPO_PUBLIC_API_URL was omitted.
const rawApiUrl = rawEnvUrl || (!isDevMode ? "https://requin-chatapp-h795.onrender.com" : "");

export const API_URL = rawApiUrl.replace(/\/+$/, "");
export const isApiConfigured = Boolean(API_URL);

export function getPeerConfig() {
  if (!API_URL) {
    return {
      host: "",
      port: 443,
      path: "/peerjs/myapp",
      secure: true,
    };
  }
  try {
    const parsed = new URL(API_URL);
    const secure = parsed.protocol === "https:";
    const port = parsed.port ? Number(parsed.port) : secure ? 443 : 80;
    return {
      host: parsed.hostname,
      port,
      path: "/peerjs/myapp",
      secure,
    };
  } catch {
    return {
      host: "",
      port: 443,
      path: "/peerjs/myapp",
      secure: true,
    };
  }
}

if (typeof __DEV__ !== "undefined" && __DEV__) {
  if (!isApiConfigured) {
    console.warn(
      '[env] EXPO_PUBLIC_API_URL is missing. Set it in Requin-Convo/.env (project root) and restart Expo with "npx expo start -c".'
    );
  } else {
    console.log("[env] API_URL:", API_URL);
  }
}
