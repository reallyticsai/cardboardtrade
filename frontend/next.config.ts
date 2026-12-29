import type { NextConfig } from "next";

/** Sent with every answer, including files and API calls. The content security policy is set in proxy.ts. */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" }, // our own PDF preview uses a frame
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  ...((process.env.STOCK_QA_DIST_DIR || process.env.CATALOG_QA_DIST_DIR) ? { distDir: process.env.STOCK_QA_DIST_DIR || process.env.CATALOG_QA_DIST_DIR } : {}),
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
  allowedDevOrigins: ["127.0.0.1"],
  serverExternalPackages: ["better-sqlite3", "exceljs", "nodemailer"],
  // proxy.ts makes Next buffer the body. Above its limit the rest is dropped without an error, so keep it over 25 MB.
  experimental: { serverActions: { bodySizeLimit: "25mb" }, proxyClientMaxBodySize: "26mb" },
};
export default nextConfig;
