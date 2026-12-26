import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep the headless-Chromium packages as real node externals (not bundled by
  // webpack) and make sure the compressed Chromium binary is traced into the
  // serverless function that generates PDFs.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  outputFileTracingIncludes: {
    // Every route that spins up headless Chromium needs the compressed binary
    // traced into its serverless bundle — otherwise executablePath() throws and
    // the PDF silently falls back to HTML / a link-only email.
    // public/fonts is the Noto Sans fallback that paints IPA / extended Latin.
    "/api/cron/send": ["./node_modules/@sparticuz/chromium/**", "./public/fonts/**"],
    "/api/cron/send-one": ["./node_modules/@sparticuz/chromium/**", "./public/fonts/**"],
    "/api/render": ["./node_modules/@sparticuz/chromium/**", "./public/fonts/**"],
    "/api/sample/[band]": ["./node_modules/@sparticuz/chromium/**", "./public/fonts/**"],
    "/api/booklet": ["./node_modules/@sparticuz/chromium/**", "./public/fonts/**"],
    "/api/runs/pdf": ["./node_modules/@sparticuz/chromium/**", "./public/fonts/**"],
    "/api/free/edition-pdf": ["./node_modules/@sparticuz/chromium/**", "./public/fonts/**"],
    "/api/admin/free-editions/preview": ["./node_modules/@sparticuz/chromium/**", "./public/fonts/**"],
    "/api/admin/free-editions/test": ["./node_modules/@sparticuz/chromium/**", "./public/fonts/**"],
    "/api/admin/free-editions/regenerate": ["./node_modules/@sparticuz/chromium/**", "./public/fonts/**"],
    "/mcp": ["./node_modules/@sparticuz/chromium/**", "./public/fonts/**"],
  },
};

export default nextConfig;
