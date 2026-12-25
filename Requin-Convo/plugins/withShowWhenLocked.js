const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withShowWhenLocked(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults?.manifest?.application?.[0];
    if (!app || !Array.isArray(app.activity)) return cfg;

    const mainActivity =
      app.activity.find(
        (a) =>
          a?.$?.["android:name"] === ".MainActivity" ||
          String(a?.$?.["android:name"] || "").endsWith(".MainActivity")
      ) || app.activity[0];

    if (mainActivity && mainActivity.$) {
      mainActivity.$["android:showWhenLocked"] = "true";
      mainActivity.$["android:turnScreenOn"] = "true";
    }
    return cfg;
  });
};
