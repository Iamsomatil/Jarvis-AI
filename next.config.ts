import type { NextConfig } from "next";
const config: NextConfig = {
  ...(process.env.JARVIS_DESKTOP_BUILD === "1"
    ? { output: "standalone" as const, outputFileTracingRoot: process.cwd() }
    : {}),
  poweredByHeader: false,
  serverExternalPackages: ["node:sqlite"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "microphone=(self), camera=(), geolocation=()",
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};
export default config;
