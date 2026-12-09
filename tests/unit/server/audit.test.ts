import { describe, expect, it } from "vitest";
import type { AuditEvent } from "@/server/audit";
import { auditContext } from "@/server/audit";
import { handleLogin, handleLogout, handleRegister, type AuthDeps } from "@/server/auth-handlers";
import { LOGIN_PER_ADDRESS } from "@/server/rate-limit";
import { memoryStore } from "../../support/memory-store";

const ORIGIN = "https://lexi.example";

function post(path: string, body: unknown, address = "203.0.113.7", cookie?: string): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: ORIGIN,
      host: "lexi.example",
      "x-real-ip": address,
      "user-agent": "test-agent",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

function setup(overrides: Partial<AuthDeps> = {}) {
  const events: AuditEvent[] = [];
  const memory = memoryStore();
  const deps: AuthDeps = { store: memory.store, audit: (event) => events.push(event), ...overrides };
  return { events, deps };
}

async function register(deps: AuthDeps) {
  const response = await handleRegister(post("/api/auth/register", { username: "mike", password: "long enough" }), deps);
  const body = (await response.json()) as { account: { id: string } };
  return { id: body.account.id, cookie: (response.headers.get("set-cookie") ?? "").split(";")[0] ?? "" };
}

describe("audit trail (D-039)", () => {
  it("records sign-up, sign-in and sign-out against the account id", async () => {
    const { events, deps } = setup();
    const { id } = await register(deps);
    const login = await handleLogin(post("/api/auth/login", { username: "mike", password: "long enough" }), deps);
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
    await handleLogout(post("/api/auth/logout", {}, undefined, cookie), deps);

    expect(events).toEqual([
      { action: "user.signup", accountId: id, outcome: "success" },
      { action: "user.login", accountId: id, outcome: "success" },
      { action: "user.logout", accountId: id, outcome: "success" },
    ]);
  });

  it("records a wrong password against the account, and an unknown username as unknown", async () => {
    const { events, deps } = setup();
    const { id } = await register(deps);
    events.length = 0;
    await handleLogin(post("/api/auth/login", { username: "mike", password: "wrong password" }), deps);
    await handleLogin(post("/api/auth/login", { username: "nobody", password: "whatever1" }), deps);

    expect(events).toEqual([
      { action: "user.login", accountId: id, outcome: "failure", reason: "invalid_credentials" },
      { action: "user.login", accountId: "unknown", outcome: "failure", reason: "invalid_credentials" },
    ]);
  });

  it("never puts the typed username or password in an event", async () => {
    const { events, deps } = setup();
    await handleLogin(post("/api/auth/login", { username: "hunter2secret", password: "hunter2secret" }), deps);
    expect(JSON.stringify(events)).not.toContain("hunter2secret");
  });

  it("records rate-limited sign-ins and a wrong sign-up code as failures", async () => {
    const { events, deps } = setup({ signupCode: "letmein" });
    await handleRegister(post("/api/auth/register", { username: "mike", password: "long enough", code: "nope" }), deps);
    for (let i = 0; i <= LOGIN_PER_ADDRESS.max; i++) {
      await handleLogin(post("/api/auth/login", { username: `user${i}`, password: "whatever1" }, "192.0.2.9"), deps);
    }

    expect(events[0]).toEqual({ action: "user.signup", accountId: "unknown", outcome: "failure", reason: "signup_code" });
    expect(events.at(-1)).toEqual({ action: "user.login", accountId: "unknown", outcome: "failure", reason: "rate_limited" });
  });

  it("does not record a sign-out without a live session", async () => {
    const { events, deps } = setup();
    await handleLogout(post("/api/auth/logout", {}), deps);
    expect(events).toEqual([]);
  });

  it("works with no audit sink at all", async () => {
    const memory = memoryStore();
    const response = await handleRegister(
      post("/api/auth/register", { username: "mike", password: "long enough" }),
      { store: memory.store },
    );
    expect(response.status).toBe(201);
  });

  it("takes the client address from x-real-ip, then the first x-forwarded-for entry", () => {
    const real = new Request(ORIGIN, { headers: { "x-real-ip": "198.51.100.4", "x-forwarded-for": "10.0.0.1" } });
    const forwarded = new Request(ORIGIN, { headers: { "x-forwarded-for": "198.51.100.5, 10.0.0.1" } });
    expect(auditContext(real).ip).toBe("198.51.100.4");
    expect(auditContext(forwarded).ip).toBe("198.51.100.5");
    expect(auditContext(new Request(ORIGIN)).ip).toBeUndefined();
  });
});
