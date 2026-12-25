import './src/calls/webrtcPolyfill';
import { registerRootComponent } from 'expo';
import { PUSH_ENABLED, getNotifications } from './src/config/features';
import {
  cancelIncomingCallNotification,
  displayIncomingCallNotification,
  getNotifee,
  handleNotifeeEvent,
} from './src/calls/callNotifications';

import App from './App';

const CALL_PUSH_TASK = 'REQUIN-CALL-PUSH-TASK';

if (PUSH_ENABLED) {
  try {
    const TaskManager = require('expo-task-manager');
    const Notifications = getNotifications();
    if (TaskManager?.defineTask && Notifications?.registerTaskAsync) {
      if (!TaskManager.isTaskDefined?.(CALL_PUSH_TASK)) {
        TaskManager.defineTask(CALL_PUSH_TASK, async ({ data, error }) => {
          if (error || !data) return;
          const payload =
            data?.data || data?.notification?.data || data || {};
          const msgType = String(payload?.type || '');
          if (!msgType) return;
          if (typeof __DEV__ !== 'undefined' && __DEV__) {
            console.log(`[callpush] data message type=${msgType}`);
          }
          if (msgType === 'call') {
            await displayIncomingCallNotification(payload);
          } else if (msgType === 'call-cancelled' || msgType === 'call_cancel') {
            await cancelIncomingCallNotification(payload?.callerId || '');
          }
        });
      }
      Notifications.registerTaskAsync(CALL_PUSH_TASK)
        .then(() => {
          if (typeof __DEV__ !== 'undefined' && __DEV__) {
            console.log('[callpush] task registered');
          }
        })
        .catch(() => {});
    }
  } catch {
    // ignore in Expo Go or unsupported native builds
  }

  try {
    const notifeeMod = getNotifee();
    if (notifeeMod?.default?.onBackgroundEvent) {
      notifeeMod.default.onBackgroundEvent(handleNotifeeEvent);
    }
  } catch {
    // ignore
  }
}

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
