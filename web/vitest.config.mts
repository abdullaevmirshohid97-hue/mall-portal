import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

// Unit tests only. Database tests (*.db.test.ts) run with `npm run test:db`.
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
    // Same APP_VERSION next.config.ts inlines, so health tests see the real version.
    // (Read inline: Vite loads this config natively and cannot import src/*.ts.)
    env: { APP_VERSION: readFileSync(new URL("../VERSION", import.meta.url), "utf8").trim() },
    exclude: [...configDefaults.exclude, "**/*.db.test.ts", "src/generated/**"],
  },
});
