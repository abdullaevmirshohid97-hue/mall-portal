// The app version has one source: the repo-root VERSION file (AGENTS.md, section 6).
// next.config.ts reads it once at dev start / build time and inlines it as
// process.env.APP_VERSION, so the running app never needs the file on disk.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SEMVER = /^\d+\.\d+\.\d+$/;

/** Reads VERSION (default: one folder above web/). Throws if missing or not X.Y.Z, so a bad release fails the build. */
export function readAppVersion(file: string = join(process.cwd(), "..", "VERSION")): string {
  const version = readFileSync(file, "utf8").trim();
  if (!SEMVER.test(version)) {
    throw new Error(`VERSION must be X.Y.Z, got "${version}" in ${file}`);
  }
  return version;
}
