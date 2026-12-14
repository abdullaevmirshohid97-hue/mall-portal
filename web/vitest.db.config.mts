import { defineConfig } from "vitest/config";

// Integration tests against the local Postgres; run one file at a time.
export default defineConfig({
  test: {
    include: ["src/**/*.db.test.ts"],
    fileParallelism: false,
  },
});
