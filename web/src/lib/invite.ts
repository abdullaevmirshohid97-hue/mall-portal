// Staff invitation rules (Stage 4 E3): pure, shared by the server and tests.
import { z } from "zod";
import { zodErrors, type FieldErrors, type Parsed } from "./catalog";

/** A link works for 72 hours (decisions 2026-12-15). */
export const INVITE_TTL_MS = 72 * 60 * 60 * 1000;
/** Same limits as Better Auth's sign-in (auth-options.ts). */
export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

/** The link's token: 32 random bytes in base64url, exactly 43 characters. */
export const LINK_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export type InviteInput = { email: string; name: string; roleId: string };

const inviteShape = z.object({
  email: z.string().trim().toLowerCase().max(254, "tooLong").pipe(z.email("emailInvalid")),
  name: z.string().trim().min(1, "required").max(120, "tooLong"),
  roleId: z.uuid("invalid"),
});

export function parseInviteInput(raw: unknown): Parsed<InviteInput> {
  const result = inviteShape.safeParse(raw);
  if (!result.success) {
    const errors = zodErrors(result.error);
    // zodErrors keeps only "tooLong"/"invalid"; these two read better in the form.
    for (const issue of result.error.issues) {
      const key = issue.path.join(".");
      if (issue.message === "emailInvalid" || issue.message === "required") errors[key] = issue.message;
    }
    return { ok: false, errors };
  }
  return { ok: true, value: result.data };
}

/**
 * The new password, typed twice. Length only: a long passphrase beats character rules.
 * Error codes (catalog.errors.*): "short", "tooLong" on the first field, "mismatch" on the second.
 */
export function parseNewPassword(first: unknown, second: unknown): Parsed<string> {
  const errors: FieldErrors = {};
  if (typeof first !== "string" || first.length < PASSWORD_MIN) errors.password = "short";
  else if (first.length > PASSWORD_MAX) errors.password = "tooLong";
  else if (first !== second) errors.confirm = "mismatch";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: first as string };
}

export type InviteState = "open" | "expired" | "accepted" | "revoked";

export function inviteState(i: { expiresAt: Date; acceptedAt: Date | null; revokedAt: Date | null }, now = new Date()): InviteState {
  if (i.acceptedAt) return "accepted";
  if (i.revokedAt) return "revoked";
  return i.expiresAt.getTime() <= now.getTime() ? "expired" : "open";
}
