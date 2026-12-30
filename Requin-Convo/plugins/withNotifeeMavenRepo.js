const { withProjectBuildGradle } = require("@expo/config-plugins");

const NOTIFEE_MAVEN_LINE =
  '    maven { url "$rootDir/../node_modules/@notifee/react-native/android/libs" }';

module.exports = function withNotifeeMavenRepo(config) {
  return withProjectBuildGradle(config, (cfg) => {
    if (cfg.modResults?.language !== "groovy") return cfg;
    const contents = cfg.modResults.contents || "";
    if (contents.includes("@notifee/react-native/android/libs")) {
      return cfg;
    }

    const pattern = /(allprojects\s*\{\s*repositories\s*\{)/;
    if (pattern.test(contents)) {
      cfg.modResults.contents = contents.replace(
        pattern,
        `$1\n${NOTIFEE_MAVEN_LINE}`
      );
    }
    return cfg;
  });
};
