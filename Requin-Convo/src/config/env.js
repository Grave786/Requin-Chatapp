const rawApiUrl = (process.env.EXPO_PUBLIC_API_URL || "").trim();

export const API_URL = rawApiUrl.replace(/\/+$/, "");
export const isApiConfigured = Boolean(API_URL);

if (typeof __DEV__ !== "undefined" && __DEV__) {
  if (!isApiConfigured) {
    console.warn(
      '[env] EXPO_PUBLIC_API_URL is missing. Set it in Requin-Convo/.env (project root) and restart Expo with "npx expo start -c".'
    );
  } else {
    console.log("[env] API_URL:", API_URL);
  }
}
