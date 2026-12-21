import * as SecureStore from "expo-secure-store";

const TOKEN_KEY = "requin_chat_auth_token";
const USER_ID_KEY = "requin_chat_user_id";
const USER_PROFILE_KEY = "requin_chat_user_profile";
const REMEMBERED_LOGIN_KEY = "requin_chat_remembered_login";
const REMEMBER_PREF_KEY = "requin_chat_remember_pref";

export async function getToken() {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setToken(token) {
  try {
    if (!token) return;
    await SecureStore.setItemAsync(TOKEN_KEY, String(token));
  } catch {
    // ignore storage errors
  }
}

export async function deleteToken() {
  try {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function getStoredUserId() {
  try {
    return await SecureStore.getItemAsync(USER_ID_KEY);
  } catch {
    return null;
  }
}

export async function setStoredUserId(userId) {
  try {
    if (!userId) return;
    await SecureStore.setItemAsync(USER_ID_KEY, String(userId));
  } catch {
    // ignore storage errors
  }
}

export async function deleteStoredUserId() {
  try {
    await SecureStore.deleteItemAsync(USER_ID_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function getStoredUserProfile() {
  try {
    const raw = await SecureStore.getItemAsync(USER_PROFILE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function setStoredUserProfile(user) {
  try {
    if (!user || typeof user !== "object") return;
    await SecureStore.setItemAsync(USER_PROFILE_KEY, JSON.stringify(user));
  } catch {
    // ignore storage errors
  }
}

export async function deleteStoredUserProfile() {
  try {
    await SecureStore.deleteItemAsync(USER_PROFILE_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function getRememberedLogin() {
  try {
    return (await SecureStore.getItemAsync(REMEMBERED_LOGIN_KEY)) || "";
  } catch {
    return "";
  }
}

export async function setRememberedLogin(loginValue) {
  try {
    const val = String(loginValue || "").trim();
    if (!val) return;
    await SecureStore.setItemAsync(REMEMBERED_LOGIN_KEY, val);
  } catch {
    // ignore storage errors
  }
}

export async function deleteRememberedLogin() {
  try {
    await SecureStore.deleteItemAsync(REMEMBERED_LOGIN_KEY);
  } catch {
    // ignore storage errors
  }
}

export async function getRememberPref() {
  try {
    const raw = await SecureStore.getItemAsync(REMEMBER_PREF_KEY);
    if (raw === "false") return false;
    return true;
  } catch {
    return true;
  }
}

export async function setRememberPref(remember) {
  try {
    await SecureStore.setItemAsync(REMEMBER_PREF_KEY, remember ? "true" : "false");
  } catch {
    // ignore storage errors
  }
}
