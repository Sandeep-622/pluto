// Demo app only: allows plain HTTP to the demo server on this computer, and to nothing else.
// Config plugins are loaded with require(), so this file stays CommonJS.
/* eslint-disable @typescript-eslint/no-require-imports */
const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
/* eslint-enable @typescript-eslint/no-require-imports */

const NETWORK_CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">localhost</domain>
        <domain includeSubdomains="false">127.0.0.1</domain>
        <domain includeSubdomains="false">10.0.2.2</domain>
    </domain-config>
</network-security-config>
`;

const withNetworkConfigFile = (config) =>
  withDangerousMod(config, [
    "android",
    (config) => {
      const folder = join(config.modRequest.platformProjectRoot, "app/src/main/res/xml");
      mkdirSync(folder, { recursive: true });
      writeFileSync(join(folder, "network_security_config.xml"), NETWORK_CONFIG);
      return config;
    }
  ]);

module.exports = (config) =>
  withAndroidManifest(withNetworkConfigFile(config), (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    application.$["android:networkSecurityConfig"] = "@xml/network_security_config";
    return config;
  });
