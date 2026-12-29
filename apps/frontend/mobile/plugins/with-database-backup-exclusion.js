// Keeps the chats saved on an iPhone out of iCloud and computer backups, as allowBackup: false does on Android.
// expo-sqlite puts its databases in Documents/SQLite. Excluding the folder covers every file in it.
// Config plugins are loaded with require(), so this file stays CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { CodeGenerator, withAppDelegate } = require("expo/config-plugins");

const EXCLUDE_DATABASES = `    if var databases = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first?.appendingPathComponent("SQLite", isDirectory: true) {
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      try? FileManager.default.createDirectory(at: databases, withIntermediateDirectories: true)
      try? databases.setResourceValues(values)
    }`;

module.exports = (config) =>
  withAppDelegate(config, (config) => {
    config.modResults.contents = CodeGenerator.mergeContents({
      src: config.modResults.contents,
      newSrc: EXCLUDE_DATABASES,
      tag: "medeula-database-backup",
      anchor: /let delegate = ReactNativeDelegate\(\)/,
      offset: 0,
      comment: "    //"
    }).contents;
    return config;
  });
