// Integration tests for staff sign-in (Stage 1 C) against the local Postgres.
// Checklist: S3 (2FA), S19 (server-side area check), S20 (revocation), S26 (rate limit),
// S28 (__Host- cookies), S29 (no self sign-up).
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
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
        "x-real-ip": opts.ip ?? freshIp(),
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

  it("does not accept a cabinet session cookie on the admin panel (per-area key)", async () => {
    const res = await post(cabinet, CABINET, "/sign-in/email", { email: users.shop.email, password: PASSWORD });
    const signed = cookieHeader(res).split("; ").find((c) => c.startsWith("__Host-cabinet_session="))!;
    const value = signed.slice(signed.indexOf("=") + 1);
    // The whole signed cookie copied into the admin cookie name is still rejected.
    const session = await admin.api.getSession({
      headers: new Headers({ cookie: `__Host-admin_session=${value}` }),
    });
    expect(session).toBeNull();
  });

  it("answers a correct password on the wrong host exactly like a wrong password", async () => {
    const wrongHost = await post(cabinet, CABINET, "/sign-in/email", { email: users.boss.email, password: PASSWORD });
    const wrongPw = await post(cabinet, CABINET, "/sign-in/email", { email: users.shop.email, password: "wrong-password-123" });
    expect(wrongHost.status).toBe(401);
    expect(await wrongHost.json()).toEqual(await wrongPw.json());
  });

  it("only exposes the endpoints we use: others are 404 (e.g. two-factor/disable)", async () => {
    const login = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: PASSWORD });
    const cookie = cookieHeader(login);
    for (const path of ["/two-factor/disable", "/change-password", "/update-user", "/revoke-sessions", "/list-sessions"]) {
      const res = await post(admin, ADMIN, path, { password: PASSWORD }, { cookie });
      expect(res.status, path).toBe(404);
    }
  });

  it("a disabled account cannot sign in, and gets the wrong-password answer (E2)", async () => {
    await prisma.user.update({ where: { id: users.boss.id }, data: { disabledAt: new Date() } });
    try {
      const disabled = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: PASSWORD });
      const wrongPw = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: "wrong-password-123" });
      expect(disabled.status).toBe(401);
      expect(await disabled.json()).toEqual(await wrongPw.json());
    } finally {
      await prisma.user.update({ where: { id: users.boss.id }, data: { disabledAt: null } });
    }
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
          "x-real-ip": freshIp(),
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
          "x-real-ip": freshIp(),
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

  it("a role change ends all of the user's sessions (DB trigger)", async () => {
    const res = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: PASSWORD });
    const cookie = cookieHeader(res);
    expect(await admin.api.getSession({ headers: new Headers({ cookie }) })).not.toBeNull();
    const analyst = await prisma.role.findUniqueOrThrow({ where: { systemKey: "analyst" } });
    await prisma.user.update({ where: { id: users.boss.id }, data: { role: "staff", roleId: analyst.id } });
    try {
      expect(await admin.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
      expect(await prisma.session.count({ where: { userId: users.boss.id } })).toBe(0);
    } finally {
      await prisma.user.update({ where: { id: users.boss.id }, data: { role: "superadmin", roleId: null } });
    }
  });

  it("moving a staff member to another role ends their sessions too (F48)", async () => {
    const [editor, analyst] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { systemKey: "content_manager" } }),
      prisma.role.findUniqueOrThrow({ where: { systemKey: "analyst" } }),
    ]);
    await prisma.user.update({ where: { id: users.boss.id }, data: { role: "staff", roleId: editor.id } });
    try {
      const res = await post(admin, ADMIN, "/sign-in/email", { email: users.boss.email, password: PASSWORD });
      const cookie = cookieHeader(res);
      expect(await admin.api.getSession({ headers: new Headers({ cookie }) })).not.toBeNull();
      await prisma.user.update({ where: { id: users.boss.id }, data: { roleId: analyst.id } });
      expect(await admin.api.getSession({ headers: new Headers({ cookie }) })).toBeNull();
    } finally {
      await prisma.user.update({ where: { id: users.boss.id }, data: { role: "superadmin", roleId: null } });
    }
  });
});

describe("rate limit IP (S26)", () => {
  it("a fake X-Forwarded-For per request does not give fresh attempts", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await admin.handler(
        new Request(`${ADMIN}/api/auth/sign-in/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ADMIN, "x-forwarded-for": `203.0.113.${i + 1}` },
          body: JSON.stringify({ email: users.boss.email, password: `spoof-${i}-xxxxxxxx` }),
        }),
      );
      statuses.push(res.status);
    }
    expect(statuses).toContain(429);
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
    // what the authenticator app does: decode the base32 secret from the QR and make a code
    const rawSecret = new TextDecoder().decode(base32.decode(secret));
    const code = await createOTP(rawSecret).totp();
    // the secret is stored encrypted, never as plain text
    const row = await prisma.twoFactor.findFirst({ where: { userId: users.otp.id } });
    expect(row!.secret).not.toContain(rawSecret);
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

    // "trust this device" (skip TOTP for 30 days) is refused
    const trust = await post(admin, ADMIN, "/two-factor/verify-totp", { code: "123456", trustDevice: true }, { cookie: challenge });
    expect(trust.status).toBe(400);

    // 4. a backup code finishes the sign-in, and cannot be used twice
    const ok = await post(admin, ADMIN, "/two-factor/verify-backup-code", { code: backupCodes[0] }, { cookie: challenge });
    expect(ok.status).toBe(200);
    expect(cookiesOf(ok).get("__Host-admin_session")).toBeDefined();

    const again = await post(admin, ADMIN, "/sign-in/email", { email: users.otp.email, password: PASSWORD });
    const reuse = await post(admin, ADMIN, "/two-factor/verify-backup-code", { code: backupCodes[0] }, { cookie: cookieHeader(again) });
    expect(reuse.status).not.toBe(200);
  });
});
