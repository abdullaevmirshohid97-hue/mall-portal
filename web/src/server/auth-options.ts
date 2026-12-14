// Better Auth configuration for the two staff entry points (Stage 1 C).
// No "server-only" import here so that tests and the seed script can use it;
// the app imports the instances from ./auth.ts, which is server-only.
import { betterAuth } from "better-auth";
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
}

/** Tight limit on endpoints that guess a secret (password, TOTP, backup code). */
const GUESS_LIMIT = { window: 60, max: 5 };

export function createAuth(area: StaffArea, prisma: PrismaClient, env: AuthEnv) {
  return betterAuth({
    appName: "POYTAXT Digital Mall",
    secret: env.secret,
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

    databaseHooks: {
      session: {
        create: {
          // Runs on every sign-in, also after a 2FA step. A tenant cannot get an
          // admin session and staff cannot get a cabinet session.
          before: async (session) => {
            const user = await prisma.user.findUnique({
              where: { id: session.userId },
              select: { role: true },
            });
            if (!user || !isRoleAllowed(area, user.role)) return false;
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
    },

    plugins: [
      twoFactor({
        issuer: "POYTAXT Mall",
        backupCodeOptions: { amount: 10, length: 10 },
      }),
    ],
  });
}

export type StaffAuth = ReturnType<typeof createAuth>;
