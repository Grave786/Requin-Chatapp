try {
  require('react-native-gesture-handler');
} catch {
  // ignore if not linked in this build
}
import './src/calls/webrtcPolyfill';
import { registerRootComponent } from 'expo';
import { PUSH_ENABLED } from './src/config/features';
import { registerBackgroundNotificationTask } from './src/notifications/backgroundTask';
import { getNotifee, handleNotifeeEvent } from './src/calls/callNotifications';

import App from './App';

if (PUSH_ENABLED) {
  try {
    registerBackgroundNotificationTask();
  } catch {
    // ignore in unsupported native builds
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
