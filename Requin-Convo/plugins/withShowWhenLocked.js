const fs = require("fs");
const path = require("path");
const {
  withAndroidManifest,
  withMainActivity,
  withMainApplication,
  withDangerousMod,
} = require("@expo/config-plugins");

const MODULE_NAME = "CallLockScreenModule";
const PACKAGE_NAME = "CallLockScreenPackage";

function buildModuleKt(pkg) {
  return `package ${pkg}

import android.app.KeyguardManager
import android.content.Context
import android.os.Build
import android.os.PowerManager
import android.view.WindowManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class ${MODULE_NAME}(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "CallLockScreen"

  @ReactMethod
  fun isDeviceLocked(promise: Promise) {
    try {
      val km = reactApplicationContext.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
      promise.resolve(km?.isKeyguardLocked == true)
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun setShowWhenLocked(enabled: Boolean) {
    val activity = reactApplicationContext.currentActivity ?: return
    activity.runOnUiThread {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        activity.setShowWhenLocked(enabled)
        activity.setTurnScreenOn(enabled)
      } else {
        if (enabled) {
          @Suppress("DEPRECATION")
          activity.window.addFlags(
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
              WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
          )
        } else {
          @Suppress("DEPRECATION")
          activity.window.clearFlags(
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
              WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
          )
        }
      }

      if (enabled) {
        try {
          val pm = activity.getSystemService(Context.POWER_SERVICE) as? PowerManager
          @Suppress("DEPRECATION")
          val wl = pm?.newWakeLock(
            PowerManager.SCREEN_BRIGHT_WAKE_LOCK or
              PowerManager.ACQUIRE_CAUSES_WAKEUP or
              PowerManager.ON_AFTER_RELEASE,
            "requin:CallWakeLock"
          )
          wl?.acquire(5000L)
        } catch (_: Exception) {
          // ignore wake lock errors
        }
      } else {
        try {
          val km = activity.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
          if (km?.isKeyguardLocked == true) {
            activity.moveTaskToBack(true)
          }
        } catch (_: Exception) {
          // ignore
        }
      }
    }
  }
}
`;
}

function buildPackageKt(pkg) {
  return `package ${pkg}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class ${PACKAGE_NAME} : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(${MODULE_NAME}(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;
}

function injectMainActivityLockHelper(contents) {
  if (contents.includes("applyCallLockScreenFromIntent")) return contents;

  let next = contents;
  const requiredImports = [
    "import android.content.Context",
    "import android.content.Intent",
    "import android.os.Build",
    "import android.os.Bundle",
    "import android.os.PowerManager",
    "import android.view.WindowManager",
  ];
  const missingImports = requiredImports.filter(
    (imp) => !new RegExp(`^\\s*${imp.replace(/\./g, "\\.")}\\s*$`, "m").test(next)
  );
  if (missingImports.length > 0) {
    next = next.replace(
      /(package\s+[^\r\n]+\r?\n)/,
      `$1\n${missingImports.join("\n")}\n`
    );
  }

  const helper = `
  private fun bundleHasCallType(bundle: Bundle?): Boolean {
    if (bundle == null) return false
    if (bundle.getString("type") == "call") return true
    if (bundle.containsKey("callId") || bundle.containsKey("callMessageId")) return true
    val nestedData = bundle.getBundle("data")
    if (nestedData != null && (nestedData.getString("type") == "call" || nestedData.containsKey("callId"))) {
      return true
    }
    return false
  }

  private fun isCallFullScreenIntent(intent: Intent?): Boolean {
    if (intent == null) return false
    val action = intent.action ?: ""
    if (action == "io.invertase.notifee.FULL_SCREEN_ACTION") return true
    val extras = intent.extras ?: return false
    if (bundleHasCallType(extras)) return true
    for (key in extras.keySet()) {
      @Suppress("DEPRECATION")
      val valObj = extras.get(key)
      if (valObj is Bundle && bundleHasCallType(valObj)) {
        return true
      }
    }
    return false
  }

  private fun applyCallLockScreenFromIntent(intent: Intent?) {
    val enabled = isCallFullScreenIntent(intent)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(enabled)
      setTurnScreenOn(enabled)
    } else if (enabled) {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    } else {
      @Suppress("DEPRECATION")
      window.clearFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }
    if (enabled) {
      try {
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        @Suppress("DEPRECATION")
        val wl = pm?.newWakeLock(
          PowerManager.SCREEN_BRIGHT_WAKE_LOCK or
            PowerManager.ACQUIRE_CAUSES_WAKEUP or
            PowerManager.ON_AFTER_RELEASE,
          "requin:CallLaunchWakeLock"
        )
        wl?.acquire(5000L)
      } catch (_: Exception) {
        // ignore
      }
    }
  }
`;

  if (next.includes("super.onCreate(null)")) {
    next = next.replace(
      "super.onCreate(null)",
      "super.onCreate(null)\n    applyCallLockScreenFromIntent(intent)"
    );
  } else if (next.includes("super.onCreate(savedInstanceState)")) {
    next = next.replace(
      "super.onCreate(savedInstanceState)",
      "super.onCreate(savedInstanceState)\n    applyCallLockScreenFromIntent(intent)"
    );
  }

  if (next.includes("override fun onNewIntent(")) {
    next = next.replace(
      /(override fun onNewIntent\([^\)]*\)\s*\{)/,
      "$1\n    setIntent(intent)\n    applyCallLockScreenFromIntent(intent)"
    );
  } else {
    next = next.replace(
      /\}\s*$/,
      `\n  override fun onNewIntent(intent: Intent) {\n    super.onNewIntent(intent)\n    setIntent(intent)\n    applyCallLockScreenFromIntent(intent)\n  }\n${helper}\n}\n`
    );
    return next;
  }

  next = next.replace(/\}\s*$/, `\n${helper}\n}\n`);
  return next;
}

module.exports = function withShowWhenLocked(config) {
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults?.manifest?.application?.[0];
    if (!app || !Array.isArray(app.activity)) return cfg;

    const mainActivity =
      app.activity.find(
        (a) =>
          a?.$?.["android:name"] === ".MainActivity" ||
          String(a?.$?.["android:name"] || "").endsWith(".MainActivity")
      ) || app.activity[0];

    if (mainActivity && mainActivity.$) {
      delete mainActivity.$["android:showWhenLocked"];
      delete mainActivity.$["android:turnScreenOn"];
    }
    return cfg;
  });

  config = withDangerousMod(config, [
    "android",
    async (cfg) => {
      const pkg = cfg.android?.package || "com.gaurav_kt_09.requinchat";
      const pkgDir = path.join(
        cfg.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "java",
        ...pkg.split(".")
      );
      fs.mkdirSync(pkgDir, { recursive: true });
      fs.writeFileSync(path.join(pkgDir, `${MODULE_NAME}.kt`), buildModuleKt(pkg));
      fs.writeFileSync(path.join(pkgDir, `${PACKAGE_NAME}.kt`), buildPackageKt(pkg));
      return cfg;
    },
  ]);

  config = withMainApplication(config, (cfg) => {
    if (cfg.modResults?.language !== "kt") return cfg;
    let src = cfg.modResults.contents;
    if (!src.includes(`${PACKAGE_NAME}()`)) {
      src = src.replace(
        /(PackageList\(this\)\.packages\.apply\s*\{)/,
        `$1\n              add(${PACKAGE_NAME}())`
      );
      cfg.modResults.contents = src;
    }
    return cfg;
  });

  config = withMainActivity(config, (cfg) => {
    if (cfg.modResults?.language !== "kt") return cfg;
    cfg.modResults.contents = injectMainActivityLockHelper(cfg.modResults.contents);
    return cfg;
  });

  return config;
};
