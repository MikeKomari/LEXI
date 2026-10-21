import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    reporters: ["default"],

    // The unit tests finish in milliseconds. The component tests do not: each one
    // renders the real screen, drives it with userEvent, and round-trips through
    // fake-indexeddb, so a single test can take a second.
    //
    // Two settings keep that from turning into random failures. The pool is capped
    // below the core count because thirteen workers on eight cores starves the
    // jsdom files, and a starved open request stalls long enough to look like a
    // deadlock. The timeout is raised because a second-long test can legitimately
    // exceed Vitest's five second default under load. The same goes for Testing
    // Library's one second findBy and waitFor limit, raised in tests/setup.ts.
    // All of them leave a genuinely hung test failing, which is the point.
    testTimeout: 20000,
    hookTimeout: 20000,
    maxWorkers: 4,
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
});
