import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Call = { url: string; body: Record<string, unknown>; auth: string | null };
let calls: Call[] = [];
let answers: ((c: Call) => Response)[] = [];

async function load() {
  vi.resetModules(); // a fresh token cache for each test
  return (await import("./sms")).sendSms;
}

beforeEach(() => {
  calls = [];
  answers = [];
  vi.stubEnv("SMS_PROVIDER", "eskiz");
  vi.stubEnv("ESKIZ_EMAIL", "mall@example.uz");
  vi.stubEnv("ESKIZ_PASSWORD", "not-a-real-one");
  vi.stubEnv("ESKIZ_FROM", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const call = { url, body: Object.fromEntries(init.body as FormData), auth: new Headers(init.headers).get("authorization") };
    calls.push(call);
    return answers.shift()!(call);
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const signIn = (t: string) => () => Response.json({ data: { token: t } });
const sent = () => Response.json({ id: "1", status: "waiting" });

it("signs in once and sends with the digits-only number", async () => {
  answers = [signIn("t1"), sent, sent];
  const sendSms = await load();
  expect(await sendSms("+998901112233", "salom")).toBe("sent");
  expect(await sendSms("+998901112244", "salom")).toBe("sent");
  expect(calls.map((c) => c.url.split("/api")[1])).toEqual(["/auth/login", "/message/sms/send", "/message/sms/send"]);
  expect(calls[1]).toMatchObject({ auth: "Bearer t1", body: { mobile_phone: "998901112233", message: "salom", from: "4546" } });
});

it("signs in again after a 401, only once", async () => {
  const no = () => new Response(null, { status: 401 });
  answers = [signIn("old"), no, signIn("new"), sent];
  let sendSms = await load();
  expect(await sendSms("+998901112233", "x")).toBe("sent");
  expect(calls[3].auth).toBe("Bearer new");
  answers = [signIn("a"), no, signIn("b"), no];
  sendSms = await load();
  expect(await sendSms("+998901112233", "x")).toBe("unavailable");
});

it("never logs the code or the phone when Eskiz refuses", async () => {
  answers = [signIn("t"), () => Response.json({ message: "kod 123456" }, { status: 400 })];
  const sendSms = await load();
  expect(await sendSms("+998901112233", "kod 123456")).toBe("refused");
  const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
  expect(logged).not.toMatch(/123456|998901112233/);
});

it("does not send without credentials", async () => {
  vi.stubEnv("ESKIZ_PASSWORD", "");
  const sendSms = await load();
  expect(await sendSms("+998901112233", "x")).toBe("unavailable");
  expect(calls).toEqual([]);
});

it("tells 'never left' from 'nobody knows'", async () => {
  const send = async (...a: typeof answers) => {
    answers = a;
    return (await load())("+998901112233", "x");
  };
  const down = () => {
    throw new DOMException("late", "TimeoutError");
  };
  expect(await send(down)).toBe("unavailable"); // signing in failed: nothing was sent
  expect(await send(() => new Response(null, { status: 400 }))).toBe("unavailable"); // wrong password
  expect(await send(signIn("t"), down)).toBe("unknown");
  expect(await send(signIn("t"), () => new Response(null, { status: 502 }))).toBe("unknown");
  expect(await send(signIn("t"), () => new Response(null, { status: 402 }))).toBe("unavailable"); // out of money
  expect(await send(signIn("t"), () => new Response(null, { status: 422 }))).toBe("refused");
});
