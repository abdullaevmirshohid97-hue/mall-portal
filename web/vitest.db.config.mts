import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Integration tests against the local Postgres; run one file at a time.
export default defineConfig({
  // Same "@/..." import alias as tsconfig.json.
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Server modules import "server-only"; outside Next it would throw.
      "server-only": fileURLToPath(new URL("./src/test/server-only-stub.ts", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.db.test.ts"],
    fileParallelism: false,
  },
});
