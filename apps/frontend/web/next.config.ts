import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

const config: NextConfig = {
  ...(isDev ? {
    async rewrites() {
      return [
        { source: "/chat/:id", destination: "/" },
        { source: "/join", destination: "/" }
      ];
    }
  } : {
    output: "export"
  }),
  poweredByHeader: false,
  trailingSlash: true,
};
export default config;
