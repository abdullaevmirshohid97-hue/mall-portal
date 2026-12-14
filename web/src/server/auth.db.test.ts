// Integration tests for staff sign-in (Stage 1 C) against the local Postgres.
// Checklist: S3 (2FA), S19 (server-side area check), S20 (revocation), S26 (rate limit),
// S28 (__Host- cookies), S29 (no self sign-up).
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import { symmetricDecrypt } from "better-auth/crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { createAuth } from "./auth-options";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});
const SECRET = "test-secret-at-least-32-characters-long!!";
const ADMIN = "https://admin.test.local";
const CABINET = "https://kabinet.test.local";
const admin = createAuth("admin", prisma, { secret: SECRET, origin: ADMIN });
const cabinet = createAuth("cabinet", prisma, { secret: SECRET, origin: CABINET });

const run = randomUUID().slice(0, 8);
const PASSWORD = "correct-horse-battery";
const users = {
  boss: { id: randomUUID(), email: `boss-${run}@test.local`, role: "superadmin" as const },
  shop: { id: randomUUID(), email: `shop-${run}@test.local`, role: "tenant" as const },
  otp: { id: randomUUID(), email: `otp-${run}@test.local`, role: "superadmin" as const },
};

let ipCounter = 0;
/** Each test gets its own fake client IP so rate limits do not leak between tests. */
function freshIp() {
  ipCounter += 1;
  return `10.${run.charCodeAt(0) % 200}.${Math.floor(ipCounter / 250)}.${ipCounter % 250}`;
}

type Auth = typeof admin;
function post(auth: Auth, origin: string, path: string, body: unknown, opts: { ip?: string; cookie?: string } = {}) {
  return auth.handler(
    new Request(`${origin}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin,
        "x-forwarded-for": opts.ip ?? freshIp(),
        ...(opts.cookie ? { cookie: opts.cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

function cookiesOf(res: Response): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const i = pair.indexOf("=");
    if (i < pair.length - 1) map.set(pair.slice(0, i), line); // skip "name=" (cookie deleted)
  }
  return map;
}

function cookieHeader(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .filter((pair) => !pair.endsWith("="))
    .join("; ");
}

beforeAll(async () => {
  const hash = await hashPassword(PASSWORD);
  for (const u of Object.values(users)) {
    await prisma.user.create({
      data: { id: u.id, name: u.role, email: u.email, emailVerified: true, role: u.role },
    });
    await prisma.account.create({
      data: { id: randomUUID(), accountId: u.id, providerId: "credential", userId: u.id, password: hash },
    });
  }
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: Object.values(users).map((u) => u.id) } } });
  await prisma.$disconnect();
});

describe("staff sign-in", () => {
  it("gives a superadmin a __Host-admin_session cookie with strict attributes (S28)", async () => {
    const res = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: PASSWORD });
    expect(res.status).toBe(200);
    const cookie = cookiesOf(res).get("__Host-admin_session");
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/; Secure/i);
    expect(cookie).toMatch(/; HttpOnly/i);
    expect(cookie).toMatch(/; SameSite=Strict/i);
    expect(cookie).toMatch(/; Path=\//i);
    expect(cookie).not.toMatch(/Domain=/i);
    // Every cookie this area sets is a __Host- cookie.
    for (const name of cookiesOf(res).keys()) expect(name.startsWith("__Host-admin")).toBe(true);
  });

  it("stores which area the session belongs to", async () => {
    const res = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: PASSWORD });
    const data = (await res.json()) as { token: string };
    const row = await prisma.session.findUnique({ where: { token: data.token } });
    expect(row?.area).toBe("admin");
  });

  it("rejects a tenant on the admin panel (S19)", async () => {
    const res = await post(admin, ADMIN, "/sign-in/email", { email: users.shop.email, password: PASSWORD });
    expect(res.status).not.toBe(200);
    expect(cookiesOf(res).get("__Host-admin_session")).toBeUndefined();
  });

  it("lets a tenant into the cabinet and rejects a superadmin there", async () => {
    const ok = await post(cabinet, CABINET, "/sign-in/email", { email: users.shop.email, password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(cookiesOf(ok).get("__Host-cabinet_session")).toBeDefined();
    const no = await post(cabinet, CABINET, "/sign-in/email", { email: users.boss.email, password: PASSWORD });
    expect(no.status).not.toBe(200);
  });

  it("does not accept a cabinet session on the admin panel", async () => {
    const res = await post(cabinet, CABINET, "/sign-in/email", { email: users.shop.email, password: PASSWORD });
    const { token } = (await res.json()) as { token: string };
    // Even with the raw token copied into the admin cookie, the signature check fails.
    const session = await admin.api.getSession({
      headers: new Headers({ cookie: `__Host-admin_session=${token}` }),
    });
    expect(session).toBeNull();
  });

  it("rejects a wrong password", async () => {
    const res = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: "wrong-password-123" });
    expect(res.status).toBe(401);
  });

  it("has no public sign-up (S29)", async () => {
    const res = await post(admin, ADMIN, "/sign-up/email", {
      email: `new-${run}@test.local`, password: PASSWORD, name: "x",
    });
    expect(res.status).not.toBe(200);
    expect(await prisma.user.count({ where: { email: `new-${run}@test.local` } })).toBe(0);
  });

  it("refuses a cookie-carrying POST from another origin (CSRF)", async () => {
    const login = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: PASSWORD });
    const res = await admin.handler(
      new Request(`${ADMIN}/api/auth/sign-out`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
          cookie: cookieHeader(login),
          "x-forwarded-for": freshIp(),
        },
        body: "{}",
      }),
    );
    expect(res.status).toBe(403);
  });

  it("refuses a cross-site form login (login CSRF)", async () => {
    const res = await admin.handler(
      new Request(`${ADMIN}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://evil.example",
          "sec-fetch-site": "cross-site",
          "sec-fetch-mode": "navigate",
          "sec-fetch-dest": "document",
          "x-forwarded-for": freshIp(),
        },
        body: JSON.stringify({ email: users.boss.email, password: PASSWORD }),
      }),
    );
    expect(res.status).toBe(403);
  });

  it("rate-limits password guessing: the 6th try in a minute gets 429 (S26)", async () => {
    const ip = freshIp();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: `guess-${i}-xxxxxxx` }, { ip });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});

describe("revocation (S20)", () => {
  it("a revoked session is rejected on the very next request", async () => {
    const res = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: PASSWORD });
    const cookie = cookieHeader(res);
    const before = await admin.api.getSession({ headers: new Headers({ cookie }) });
    expect(before?.user.id).toBe(users.boss.id);

    // e.g. superadmin removes the account's sessions
    await prisma.session.deleteMany({ where: { userId: users.boss.id } });

    const after = await admin.api.getSession({ headers: new Headers({ cookie }) });
    expect(after).toBeNull();
  });

  it("a role change takes effect immediately (no cached role)", async () => {
    const res = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: PASSWORD });
    const cookie = cookieHeader(res);
    await prisma.user.update({ where: { id: users.boss.id }, data: { role: "tenant" } });
    try {
      const after = await admin.api.getSession({ headers: new Headers({ cookie }) });
      expect(after?.user.role).toBe("tenant"); // getStaffSession() then rejects it via isRoleAllowed
    } finally {
      await prisma.user.update({ where: { id: users.boss.id }, data: { role: "superadmin" } });
    }
  });
});

describe("two-factor (S3)", () => {
  it("enable -> verify -> sign-in needs a TOTP code; backup codes work once", async () => {
    // 1. sign in and turn on 2FA
    const login = await post(admin, ADMIN, "/sign-in/email", { email: users.otp.email, password: PASSWORD });
    const cookie = cookieHeader(login);
    const enable = await post(admin, ADMIN, "/two-factor/enable", { password: PASSWORD }, { cookie });
    expect(enable.status).toBe(200);
    const { totpURI, backupCodes } = (await enable.json()) as { totpURI: string; backupCodes: string[] };
    expect(backupCodes).toHaveLength(10);
    const secret = new URL(totpURI).searchParams.get("secret")!;

    // 2. confirm with a code from the authenticator app
    const row = await prisma.twoFactor.findFirst({ where: { userId: users.otp.id } });
    const rawSecret = await symmetricDecrypt({ key: SECRET, data: row!.secret });
    const code = await createOTP(rawSecret).totp();
    expect(secret.length).toBeGreaterThan(0);
    const verify = await post(admin, ADMIN, "/two-factor/verify-totp", { code }, { cookie });
    expect(verify.status).toBe(200);
    const user = await prisma.user.findUnique({ where: { id: users.otp.id } });
    expect(user?.twoFactorEnabled).toBe(true);

    // 3. next sign-in: password alone gives NO session, only a 2FA challenge
    const step1 = await post(admin, ADMIN, "/sign-in/email", { email: users.otp.email, password: PASSWORD });
    expect(((await step1.json()) as { twoFactorRedirect?: boolean }).twoFactorRedirect).toBe(true);
    expect(cookiesOf(step1).get("__Host-admin_session")).toBeUndefined();
    const challenge = cookieHeader(step1);

    // a wrong code is refused
    const bad = await post(admin, ADMIN, "/two-factor/verify-totp", { code: "000000" }, { cookie: challenge });
    expect(bad.status).not.toBe(200);

    // 4. a backup code finishes the sign-in, and cannot be used twice
    const ok = await post(admin, ADMIN, "/two-factor/verify-backup-code", { code: backupCodes[0] }, { cookie: challenge });
    expect(ok.status).toBe(200);
    expect(cookiesOf(ok).get("__Host-admin_session")).toBeDefined();

    const again = await post(admin, ADMIN, "/sign-in/email", { email: users.otp.email, password: PASSWORD });
    const reuse = await post(admin, ADMIN, "/two-factor/verify-backup-code", { code: backupCodes[0] }, { cookie: cookieHeader(again) });
    expect(reuse.status).not.toBe(200);
  });
});
