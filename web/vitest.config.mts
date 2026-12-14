import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

// Unit tests only. Database tests (*.db.test.ts) run with `npm run test:db`.
export default defineConfig({
  // Same "@/..." import alias as tsconfig.json.
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    exclude: [...configDefaults.exclude, "**/*.db.test.ts", "src/generated/**"],
  },
});
