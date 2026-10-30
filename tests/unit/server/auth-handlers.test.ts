import { describe, expect, it } from "vitest";
import {
  currentAccount,
  handleLogin,
  handleLogout,
  handleRegister,
  handleSession,
  type AuthDeps,
} from "@/server/auth-handlers";
import { SESSION_DAYS } from "@/server/session";
import { memoryStore } from "../../support/memory-store";

const ORIGIN = "https://lexi.example";

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, host: "lexi.example", ...headers },
    body: JSON.stringify(body),
  });
}

function get(path: string, cookie?: string): Request {
  return new Request(`${ORIGIN}${path}`, { headers: cookie ? { cookie } : {} });
}

/** The `name=value` part of a Set-Cookie header, ready to send back. */
function cookieFrom(response: Response): string {
  const header = response.headers.get("set-cookie") ?? "";
  return header.split(";")[0] ?? "";
}

function setup(overrides: Partial<AuthDeps> = {}) {
  const memory = memoryStore();
  const deps: AuthDeps = { store: memory.store, ...overrides };
  return { ...memory, deps };
}

describe("register", () => {
  it("creates the account, stores only a hash and signs the person in", async () => {
    const { deps, accounts } = setup();
    const response = await handleRegister(post("/api/auth/register", { username: " Mike ", password: "long enough" }), deps);

    expect(response.status).toBe(201);
    const body = (await response.json()) as { account: { username: string } };
    expect(body.account.username).toBe("mike");
    expect(accounts.get("mike")?.passwordHash).toMatch(/^scrypt\$/);
    expect(accounts.get("mike")?.passwordHash).not.toContain("long enough");

    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/^__Host-lexi_session=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=2592000; Secure$/);
    expect(response.headers.get("cache-control")).toBe("no-store");

    const session = await handleSession(get("/api/auth/session", cookieFrom(response)), deps);
    expect(await session.json()).toMatchObject({ account: { username: "mike" } });
  });

  it("refuses a taken username, whatever its case", async () => {
    const { deps } = setup();
    await handleRegister(post("/api/auth/register", { username: "mike", password: "long enough" }), deps);
    const again = await handleRegister(post("/api/auth/register", { username: "MIKE", password: "other password" }), deps);
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ error: { code: "username-taken" }, field: "username" });
  });

  it("names the field that failed validation", async () => {
    const { deps } = setup();
    const response = await handleRegister(post("/api/auth/register", { username: "mike", password: "short" }), deps);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "bad-request" }, field: "password" });
  });

  it("needs the sign-up code when the server sets one", async () => {
    const { deps, accounts } = setup({ signupCode: "open-sesame" });
    const credentials = { username: "mike", password: "long enough" };

    const missing = await handleRegister(post("/api/auth/register", credentials), deps);
    const wrong = await handleRegister(post("/api/auth/register", { ...credentials, code: "open-sesam" }), deps);
    expect(missing.status).toBe(403);
    expect(wrong.status).toBe(403);
    expect(accounts.size).toBe(0);

    const right = await handleRegister(post("/api/auth/register", { ...credentials, code: "open-sesame" }), deps);
    expect(right.status).toBe(201);
  });

  it("refuses a post from another site", async () => {
    const { deps, accounts } = setup();
    const response = await handleRegister(
      post("/api/auth/register", { username: "mike", password: "long enough" }, { origin: "https://evil.example" }),
      deps,
    );
    expect(response.status).toBe(403);
    expect(accounts.size).toBe(0);
  });

  it("leaves Secure off on plain-HTTP development servers", async () => {
    const { deps } = setup();
    const request = new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { origin: "http://localhost:3000", host: "localhost:3000" },
      body: JSON.stringify({ username: "mike", password: "long enough" }),
    });
    const response = await handleRegister(request, deps);
    expect(response.headers.get("set-cookie")).toMatch(/^lexi_session=/);
    expect(response.headers.get("set-cookie")).not.toContain("Secure");
  });
});

describe("log in and out", () => {
  async function registered() {
    const context = setup();
    await handleRegister(post("/api/auth/register", { username: "mike", password: "long enough" }), context.deps);
    return context;
  }

  it("logs in with the right password, in any username case", async () => {
    const { deps } = await registered();
    const response = await handleLogin(post("/api/auth/login", { username: "Mike", password: "long enough" }), deps);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ account: { username: "mike" } });
    expect(cookieFrom(response)).toMatch(/^__Host-lexi_session=/);
  });

  it("gives one answer for a wrong password, an unknown user and a malformed body", async () => {
    const { deps } = await registered();
    const answers = await Promise.all(
      [
        { username: "mike", password: "wrong password" },
        { username: "nobody", password: "long enough" },
        { username: "x", password: "y" },
      ].map((body) => handleLogin(post("/api/auth/login", body), deps)),
    );
    for (const response of answers) {
      expect(response.status).toBe(401);
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(await response.json()).toEqual({
        error: { code: "invalid-credentials", message: "Wrong username or password." },
      });
    }
  });

  it("ends the session on log out, so the old cookie stops working", async () => {
    const { deps, sessions } = await registered();
    const login = await handleLogin(post("/api/auth/login", { username: "mike", password: "long enough" }), deps);
    const cookie = cookieFrom(login);

    const logout = await handleLogout(post("/api/auth/logout", {}, { cookie }), deps);
    expect(logout.headers.get("set-cookie")).toMatch(/^__Host-lexi_session=; .*Max-Age=0/);
    expect(await currentAccount(get("/", cookie), deps)).toBeUndefined();
    // The session from registering is still there; only the logged-out one went.
    expect(sessions.size).toBe(1);
  });

  it("stops honouring a session once it expires", async () => {
    let now = new Date("2026-10-28T00:00:00Z");
    const { deps } = setup({ now: () => now });
    const response = await handleRegister(post("/api/auth/register", { username: "mike", password: "long enough" }), deps);
    const cookie = cookieFrom(response);

    now = new Date(now.getTime() + (SESSION_DAYS * 24 - 1) * 60 * 60 * 1000);
    expect(await currentAccount(get("/", cookie), deps)).toMatchObject({ username: "mike" });
    now = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    expect(await currentAccount(get("/", cookie), deps)).toBeUndefined();
  });

  it("ignores a bare-named session cookie over HTTPS, which a sibling subdomain could have set", async () => {
    const { deps } = await registered();
    const login = await handleLogin(post("/api/auth/login", { username: "mike", password: "long enough" }), deps);
    const token = cookieFrom(login).split("=")[1];
    expect(await currentAccount(get("/", `lexi_session=${token}`), deps)).toBeUndefined();
    expect(await currentAccount(get("/", `__Host-lexi_session=${token}`), deps)).toMatchObject({ username: "mike" });
  });

  it("reports no account for a missing or forged cookie", async () => {
    const { deps } = await registered();
    for (const cookie of [undefined, "__Host-lexi_session=forged", "other=1"]) {
      const response = await handleSession(get("/api/auth/session", cookie), deps);
      expect(await response.json()).toEqual({ account: null, signupCodeRequired: false });
    }
  });
});
