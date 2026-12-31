import { DeviceEventEmitter } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const DIAG_LOG_KEY = "rq:diag:logs";
const MAX_DIAG_LOGS = 100;
export const DIAG_LOG_UPDATED_EVENT = "rq-diag-log-updated";

export async function getDiagLogs() {
  try {
    const raw = await AsyncStorage.getItem(DIAG_LOG_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function appendDiagLog({
  source = "app",
  event = "",
  type = "",
  testId = "",
  ok = true,
  detail = "",
} = {}) {
  try {
    const entry = {
      ts: new Date().toISOString(),
      source: String(source || "app"),
      event: String(event || ""),
      type: String(type || ""),
      testId: String(testId || ""),
      ok: Boolean(ok),
      detail: String(detail || "").slice(0, 240),
    };
    const existing = await getDiagLogs();
    const next = [entry, ...existing].slice(0, MAX_DIAG_LOGS);
    await AsyncStorage.setItem(DIAG_LOG_KEY, JSON.stringify(next));
    DeviceEventEmitter.emit(DIAG_LOG_UPDATED_EVENT, entry);
  } catch {
    // never throw from diagnostics logger
  }
}

export async function clearDiagLogs() {
  try {
    await AsyncStorage.removeItem(DIAG_LOG_KEY);
    DeviceEventEmitter.emit(DIAG_LOG_UPDATED_EVENT, null);
  } catch {
    // ignore
  }
}
