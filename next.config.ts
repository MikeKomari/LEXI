import type { NextConfig } from "next";

/*
 * `output: "standalone"` emits the traced bundle the Dockerfile copies out of
 * `.next/standalone`. Vercel performs its own output tracing and fails during
 * its post-build packaging step when standalone output is enabled as well, so
 * it is opt-in and only set by the container build (see Dockerfile).
 */
/*
 * Sent on every response. The CSP is deliberately narrow: it forbids framing
 * (clickjacking on the log-in dialog), plugins and <base>/<form> retargeting,
 * but does not restrict scripts, because the theme bootstrap in app/layout.tsx
 * and Next's own inline scripts would need nonces for that. No HTML is ever
 * built from user data, so script-src would only be extra depth.
 * HSTS leaves out includeSubDomains so it cannot affect other hosts on a custom domain.
 */
const securityHeaders = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" as const } : {}),
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The worker must never be served from a cache, or a fixed version could never replace it.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
