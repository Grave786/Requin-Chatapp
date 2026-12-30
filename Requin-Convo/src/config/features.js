import { NativeModules } from "react-native";
import Constants from "expo-constants";

export const PUSH_ENABLED =
  Constants?.executionEnvironment !== "storeClient" &&
  process.env.EXPO_PUBLIC_PUSH_ENABLED !== "0";

// Set to true only after the message notification handler (Notifee MESSAGING style with Reply / Mark as read) is implemented and tested.
export const MESSAGE_DATA_ENABLED = true;

if (__DEV__) {
  console.log(PUSH_ENABLED ? "[push] enabled" : "[push] disabled (Expo Go)");
}

let cachedNotifications = undefined;
let handlerConfigured = false;

function hasExpoPushTokenManager() {
  try {
    if (globalThis?.expo?.modules?.ExpoPushTokenManager) return true;
    if (NativeModules?.ExpoPushTokenManager) return true;
    const { requireOptionalNativeModule } = require("expo-modules-core");
    if (typeof requireOptionalNativeModule === "function") {
      return Boolean(requireOptionalNativeModule("ExpoPushTokenManager"));
    }
  } catch {
    return false;
  }
  return false;
}

export function getNotifications() {
  if (!PUSH_ENABLED) return null;
  if (cachedNotifications !== undefined) return cachedNotifications;
  if (!hasExpoPushTokenManager()) {
    cachedNotifications = null;
    return null;
  }
  try {
    const mod = require("expo-notifications");
    cachedNotifications = mod || null;
  } catch {
    cachedNotifications = null;
  }
  if (cachedNotifications && !handlerConfigured) {
    handlerConfigured = true;
    try {
      cachedNotifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: false,
          shouldPlaySound: false,
          shouldSetBadge: false,
          shouldShowBanner: false,
          shouldShowList: false,
        }),
      });
    } catch {
      // ignore
    }
  }
  return cachedNotifications;
}
