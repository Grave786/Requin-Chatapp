import React from 'react';
import { registerRootComponent } from 'expo';
import BootErrorScreen from './src/components/BootErrorScreen';

try {
  require('react-native-gesture-handler');
} catch (e) {
  console.warn('[boot] gesture-handler skipped:', e?.name, e?.message);
}

try {
  require('./src/calls/webrtcPolyfill');
} catch (e) {
  console.warn('[boot] webrtcPolyfill failed:', e?.name, e?.message);
}

try {
  const { PUSH_ENABLED } = require('./src/config/features');
  if (PUSH_ENABLED) {
    try {
      const {
        registerBackgroundNotificationTask,
      } = require('./src/notifications/backgroundTask');
      registerBackgroundNotificationTask();
    } catch (e) {
      console.warn('[boot] backgroundTask failed:', e?.name, e?.message);
    }

    try {
      const {
        getNotifee,
        handleNotifeeEvent,
      } = require('./src/calls/callNotifications');
      const notifeeMod = getNotifee();
      if (notifeeMod?.default?.onBackgroundEvent) {
        notifeeMod.default.onBackgroundEvent(handleNotifeeEvent);
      }
    } catch (e) {
      console.warn('[boot] notifee background handler failed:', e?.name, e?.message);
    }
  }
} catch (e) {
  console.warn('[boot] push init failed:', e?.name, e?.message);
}

let App = null;
let bootError = null;
try {
  App = require('./App').default;
} catch (e) {
  bootError = e;
  console.warn('[boot] App load failed:', e?.name, e?.message);
}

if (bootError || !App) {
  registerRootComponent(() => <BootErrorScreen error={bootError} />);
} else {
  registerRootComponent(App);
}
