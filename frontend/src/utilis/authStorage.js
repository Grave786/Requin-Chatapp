const USER_KEY = "chat-app-user";
const TOKEN_KEY = "chat-app-token";

export function getStoredUser() {
  try {
    return localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
  } catch (e) {
    return null;
  }
}

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
  } catch (e) {
    return null;
  }
}

export function hasActiveSession() {
  return Boolean(getStoredUser());
}

export function saveAuthSession({ userId, token, remember = true }) {
  clearAuthSession();
  const target = remember ? localStorage : sessionStorage;
  try {
    target.setItem(USER_KEY, JSON.stringify(userId));
    if (token) {
      target.setItem(TOKEN_KEY, token);
    }
  } catch (e) {
    // Ignore storage quota/access errors
  }
}

export function clearAuthSession() {
  try {
    localStorage.removeItem(USER_KEY);
    localStorage.removeItem(TOKEN_KEY);
  } catch (e) {
    // Ignore storage errors
  }
  try {
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  } catch (e) {
    // Ignore storage errors
  }
}
