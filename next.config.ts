import type { NextConfig } from "next";

/*
 * `output: "standalone"` emits the traced bundle the Dockerfile copies out of
 * `.next/standalone`. Vercel performs its own output tracing and fails during
 * its post-build packaging step when standalone output is enabled as well, so
 * it is opt-in and only set by the container build (see Dockerfile).
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(process.env.DOCKER_BUILD === "1" ? { output: "standalone" as const } : {}),
};

export default nextConfig;
