import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { readAppVersion } from "./src/server/version";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // One version source: the repo-root VERSION file, inlined at dev start / build.
  env: { APP_VERSION: readAppVersion() },
  cacheComponents: true,
  partialPrefetching: true,
  // Product photos go through app/api/cabinet/products/[id]/images (auth first,
  // then a capped read), so server actions keep the default 1 MB body limit.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          // Scripts are not restricted yet (inline theme script; nonce-based CSP is a
          // separate task). These directives block clickjacking, <base> and plugin tricks.
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
