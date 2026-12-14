import { configDefaults, defineConfig } from "vitest/config";

// Unit tests only. Database tests (*.db.test.ts) run with `npm run test:db`.
export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "**/*.db.test.ts", "src/generated/**"],
  },
});
