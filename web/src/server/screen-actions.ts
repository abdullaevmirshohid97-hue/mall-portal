"use server";
// Form actions for screens (Stage 5 A). Admin actions read the staff session;
// the device's pairing action is public, rate-limited, and sets the device cookie.
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import type { FieldErrors } from "@/lib/catalog";
import { isLocale } from "@/lib/routing";
import { SCREEN_COOKIE, SCREEN_COOKIE_MAX_AGE_S } from "@/lib/screens";
import { getStaffSession } from "./auth";
import { takeToken } from "./rate-limit";
import * as screens from "./screens";

export type ScreenFormState = { errors?: FieldErrors; saved?: boolean; values?: Record<string, unknown>; attempt: number };
export type PairState = { error?: "codeInvalid" | "tooMany"; attempt: number };

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

function fields(fd: FormData) {
  return { name: str(fd, "name") ?? "", kind: str(fd, "kind") ?? "", orientation: str(fd, "orientation") ?? "portrait", zoneKey: str(fd, "zoneKey") ?? "" };
}

async function staff() {
  const s = await getStaffSession("admin");
  return s ? { userId: s.userId, access: s.access } : null;
}

function answer(prev: ScreenFormState, r: screens.ScreenResult, values: Record<string, unknown>): ScreenFormState {
  if (!r.ok) return { errors: r.errors, values, attempt: prev.attempt + 1 };
  refresh();
  return { saved: true, attempt: prev.attempt + 1 };
}

export async function createScreenAction(prev: ScreenFormState, fd: FormData): Promise<ScreenFormState> {
  const a = await staff();
  if (!a) return { errors: { _form: "unauthorized" }, attempt: prev.attempt + 1 };
  const values = fields(fd);
  return answer(prev, await screens.createScreen(a, values), values);
}

export async function updateScreenAction(prev: ScreenFormState, fd: FormData): Promise<ScreenFormState> {
  const a = await staff();
  if (!a) return { errors: { _form: "unauthorized" }, attempt: prev.attempt + 1 };
  const values = fields(fd);
  return answer(prev, await screens.updateScreen(a, str(fd, "id"), values), values);
}

type Simple = { ok: boolean; error?: string };
const simple = (r: screens.ScreenResult): Simple => {
  if (r.ok) refresh();
  return r.ok ? { ok: true } : { ok: false, error: Object.values(r.errors)[0] };
};

export async function setScreenActiveAction(id: unknown, active: boolean): Promise<Simple> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  return simple(await screens.setScreenActive(a, id, active === true));
}

export async function revokeScreenAction(id: unknown): Promise<Simple> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  return simple(await screens.revokeScreenDevices(a, id));
}

export async function pairingCodeAction(id: unknown): Promise<{ ok: true; code: string; expiresAt: string } | { ok: false; error: string }> {
  const a = await staff();
  if (!a) return { ok: false, error: "unauthorized" };
  const r = await screens.newPairingCode(a, id);
  if (!r.ok) return { ok: false, error: Object.values(r.errors)[0] ?? "unknown" };
  refresh();
  return { ok: true, code: r.code, expiresAt: r.expiresAt.toISOString() };
}

/** 10 tries per device address and 200 in all per 10 minutes: 10^8 codes stay out of reach. */
const PAIR_TRIES_PER_IP = 10;
const PAIR_TRIES_ALL = 200;
const WINDOW_MS = 10 * 60 * 1000;

export async function pairAction(prev: PairState, fd: FormData): Promise<PairState> {
  const h = await headers();
  const ip = (process.env.AUTH_IP_HEADER && h.get(process.env.AUTH_IP_HEADER)) || h.get("x-real-ip") || "unknown";
  if (!takeToken(`pair:${ip}`, PAIR_TRIES_PER_IP, WINDOW_MS) || !takeToken("pair:all", PAIR_TRIES_ALL, WINDOW_MS)) {
    return { error: "tooMany", attempt: prev.attempt + 1 };
  }
  const r = await screens.pairDevice(str(fd, "code"));
  if (!r.ok) return { error: r.error, attempt: prev.attempt + 1 };
  (await cookies()).set(SCREEN_COOKIE, r.token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: SCREEN_COOKIE_MAX_AGE_S });
  const locale = str(fd, "locale");
  redirect(`/${locale && isLocale(locale) ? locale : "uz"}`);
}
