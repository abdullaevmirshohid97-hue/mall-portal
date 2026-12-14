// Prisma CLI config (migrate, generate). The CLI connects as db_migrator,
// the schema owner. The running app uses DATABASE_URL (db_app) instead.
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env["MIGRATION_DATABASE_URL"],
  },
});
