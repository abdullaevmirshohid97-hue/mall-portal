// Better Auth configuration for the two staff entry points (Stage 1 C).
// No "server-only" import here so that tests and the seed script can use it;
// the app imports the instances from ./auth.ts, which is server-only.
import { createHmac } from "node:crypto";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { hashPassword } from "better-auth/crypto";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { twoFactor } from "better-auth/plugins/two-factor";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  authCookiePrefix,
  isRoleAllowed,
  sessionCookieName,
  type StaffArea,
} from "@/lib/areas";

export interface AuthEnv {
  secret: string;
  /** Public origin of this area, e.g. https://admin.example.uz */
  origin: string;
  /**
   * Header that carries the real client IP. Our reverse proxy must SET it
   * (overwrite, not append), otherwise clients could fake it. Default: x-real-ip.
   */
  ipHeader?: string;
}

/**
 * Every Better Auth endpoint we use. Anything else (change-password, update-user,
 * list/revoke sessions, two-factor/disable, ...) returns 404 until we build and
 * review a screen for it. Admin staff can therefore not switch 2FA off (S3).
 */
const ALLOWED_PATHS = new Set([
  "/sign-in/email",
  "/sign-out",
  "/get-session",
  "/two-factor/enable",
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
]);

/**
 * A separate signing/encryption key per area, derived from one env secret.
 * A cabinet session cookie therefore has an invalid signature on admin.
 */
export function areaSecret(secret: string, area: StaffArea): string {
  return createHmac("sha256", secret).update(`poytaxt-auth:${area}`).digest("base64url");
}

const INVALID_LOGIN = { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" };

/** Tight limit on endpoints that guess a secret (password, TOTP, backup code). */
const GUESS_LIMIT = { window: 60, max: 5 };

export function createAuth(area: StaffArea, prisma: PrismaClient, env: AuthEnv) {
  return betterAuth({
    appName: "POYTAXT Digital Mall",
    secret: areaSecret(env.secret, area),
    baseURL: env.origin,
    // Only this area's own origin may POST here (CSRF protection).
    trustedOrigins: [env.origin],
    database: prismaAdapter(prisma, { provider: "postgresql" }),

    emailAndPassword: {
      enabled: true,
      // Staff accounts are created by invitation only (F32). Nobody signs up here.
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },

    user: {
      modelName: "user",
      additionalFields: {
        // input: false -> a client can never send its own role.
        role: { type: "string", input: false, required: false },
        roleId: { type: "string", input: false, required: false },
        authzVersion: { type: "number", input: false, required: false },
      },
    },

    session: {
      // Short session for staff; no cookie cache, so a revoked session or a
      // changed role is rejected on the very next request (S20, S21).
      expiresIn: 60 * 60 * 12,
      updateAge: 60 * 60,
      cookieCache: { enabled: false },
      additionalFields: {
        area: { type: "string", input: false, required: true },
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (!ALLOWED_PATHS.has(ctx.path)) throw APIError.fromStatus("NOT_FOUND");
        // "Trust this device" would skip TOTP for 30 days; staff always enter a code.
        if (ctx.body?.trustDevice) throw APIError.fromStatus("BAD_REQUEST", { message: "trustDevice is disabled" });
        if (ctx.path === "/sign-in/email") {
          // A real account with a role from the other area gets exactly the same
          // answer as a wrong password, so this host cannot confirm a password
          // for an account that belongs to the other one. Hashing keeps the timing equal.
          const email = String(ctx.body?.email ?? "").toLowerCase();
          const user = await prisma.user.findUnique({ where: { email }, select: { role: true, disabledAt: true } });
          // A disabled account (E2) gets the same answer too.
          if (user && (!isRoleAllowed(area, user.role) || user.disabledAt)) {
            await hashPassword(String(ctx.body?.password ?? ""));
            throw APIError.from("UNAUTHORIZED", INVALID_LOGIN);
          }
        }
      }),
    },

    databaseHooks: {
      session: {
        create: {
          // Runs on every sign-in, also after a 2FA step. A tenant cannot get an
          // admin session and staff cannot get a cabinet session.
          before: async (session) => {
            const user = await prisma.user.findUnique({
              where: { id: session.userId },
              select: { role: true, disabledAt: true },
            });
            if (!user || user.disabledAt || !isRoleAllowed(area, user.role)) return false;
            return { data: { ...session, area } };
          },
        },
      },
    },

    rateLimit: {
      enabled: true, // Better Auth turns it off outside production by default.
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": GUESS_LIMIT,
        "/two-factor/verify-totp": GUESS_LIMIT,
        "/two-factor/verify-backup-code": GUESS_LIMIT,
        "/two-factor/enable": GUESS_LIMIT,
        "/request-password-reset": GUESS_LIMIT,
      },
    },

    advanced: {
      // We name the cookies ourselves with "__Host-", so turn off the automatic
      // "__Secure-" prefix and force Secure on every cookie instead.
      useSecureCookies: false,
      // Better Auth switches these checks off when NODE_ENV=test; keep them on always.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      cookiePrefix: authCookiePrefix(area),
      cookies: {
        session_token: { name: sessionCookieName(area) },
      },
      defaultCookieAttributes: {
        secure: true,
        httpOnly: true,
        sameSite: "strict",
        path: "/",
      },
      database: { generateId: () => crypto.randomUUID() },
      ipAddress: { ipAddressHeaders: [env.ipHeader ?? "x-real-ip"] },
    },

    plugins: [
      twoFactor({
        issuer: "POYTAXT Mall",
        backupCodeOptions: { amount: 10, length: 10 },
        trustDeviceMaxAge: 60, // unused: trustDevice is rejected in hooks.before
      }),
    ],
  });
}

export type StaffAuth = ReturnType<typeof createAuth>;
