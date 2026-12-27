import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.medeula.app",
  appName: "Medeula",
  webDir: "../web/out",
  server: {
    androidScheme: "https",
    hostname: "localhost"
  },
  loggingBehavior: "none",
  android: {
    allowMixedContent: false
  },
  plugins: {
    SocialLogin: {
      providers: {
        google: true,
        apple: false,
        facebook: false,
        twitter: false
      }
    }
  }
};

export default config;
