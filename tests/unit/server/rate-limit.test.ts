import { describe, expect, it } from "vitest";
import nextConfig from "@/next.config";
import { handleLogin, handleRegister, type AuthDeps } from "@/server/auth-handlers";
import {
  LOGIN_PER_ADDRESS,
  LOGIN_PER_USERNAME,
  REGISTER_PER_ADDRESS,
  addressBucket,
  clientAddress,
} from "@/server/rate-limit";
import { memoryStore } from "../../support/memory-store";

const ORIGIN = "https://lexi.example";

function post(path: string, body: unknown, address = "203.0.113.7"): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, host: "lexi.example", "x-real-ip": address },
    body: JSON.stringify(body),
  });
}

function setup() {
  const memory = memoryStore();
  let now = new Date("2026-11-10T09:00:00Z");
  const deps: AuthDeps = { store: memory.store, now: () => now };
  const advance = (seconds: number) => {
    now = new Date(now.getTime() + seconds * 1000);
  };
  return { ...memory, deps, advance };
}

async function registerMike(deps: AuthDeps) {
  const response = await handleRegister(post("/api/auth/register", { username: "mike", password: "long enough" }, "198.51.100.1"), deps);
  expect(response.status).toBe(201);
}

describe("log in rate limit", () => {
  it("refuses a username after too many guesses, even from many addresses and with the right password", async () => {
    const { deps } = setup();
    await registerMike(deps);

    for (let i = 0; i < LOGIN_PER_USERNAME.max; i += 1) {
      const response = await handleLogin(post("/api/auth/login", { username: "mike", password: `guess ${i}xx` }, `192.0.2.${i}`), deps);
      expect(response.status).toBe(401);
    }

    const blocked = await handleLogin(post("/api/auth/login", { username: "mike", password: "long enough" }, "192.0.2.200"), deps);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBe(LOGIN_PER_USERNAME.windowSeconds);
    expect(blocked.headers.get("set-cookie")).toBeNull();
    expect(await blocked.json()).toMatchObject({ error: { code: "rate-limited" } });
  });

  it("answers an unknown username the same way, so a refusal does not reveal which accounts exist", async () => {
    const { deps } = setup();
    for (let i = 0; i < LOGIN_PER_USERNAME.max; i += 1) {
      await handleLogin(post("/api/auth/login", { username: "nobody", password: "whatever1" }, `192.0.2.${i}`), deps);
    }
    const blocked = await handleLogin(post("/api/auth/login", { username: "nobody", password: "whatever1" }, "192.0.2.200"), deps);
    expect(blocked.status).toBe(429);
  });

  it("lets the person in again once the window has passed", async () => {
    const { deps, advance } = setup();
    await registerMike(deps);
    for (let i = 0; i <= LOGIN_PER_USERNAME.max; i += 1) {
      await handleLogin(post("/api/auth/login", { username: "mike", password: "wrong password" }, `192.0.2.${i}`), deps);
    }

    advance(LOGIN_PER_USERNAME.windowSeconds);
    const response = await handleLogin(post("/api/auth/login", { username: "mike", password: "long enough" }), deps);
    expect(response.status).toBe(200);
  });

  it("refuses one address spraying many usernames, including malformed bodies", async () => {
    const { deps } = setup();
    for (let i = 0; i < LOGIN_PER_ADDRESS.max; i += 1) {
      const body = i % 2 === 0 ? { username: `user${i}`, password: "password1" } : { nonsense: true };
      expect((await handleLogin(post("/api/auth/login", body), deps)).status).toBe(401);
    }
    const blocked = await handleLogin(post("/api/auth/login", { username: "fresh", password: "password1" }), deps);
    expect(blocked.status).toBe(429);

    const elsewhere = await handleLogin(post("/api/auth/login", { username: "fresh", password: "password1" }, "198.51.100.9"), deps);
    expect(elsewhere.status).toBe(401);
  });
});

describe("sign-up rate limit", () => {
  it("refuses an address after too many sign-ups, before creating anything", async () => {
    const { deps, accounts } = setup();
    for (let i = 0; i < REGISTER_PER_ADDRESS.max; i += 1) {
      const response = await handleRegister(post("/api/auth/register", { username: `user${i}`, password: "long enough" }), deps);
      expect(response.status).toBe(201);
    }

    const blocked = await handleRegister(post("/api/auth/register", { username: "one-more", password: "long enough" }), deps);
    expect(blocked.status).toBe(429);
    expect(accounts.has("one-more")).toBe(false);
  });
});

describe("clientAddress", () => {
  const withHeaders = (headers: Record<string, string>) => new Request(ORIGIN, { headers });

  it("prefers x-real-ip, then the first x-forwarded-for entry", () => {
    expect(clientAddress(withHeaders({ "x-real-ip": "203.0.113.1", "x-forwarded-for": "198.51.100.1" }))).toBe("203.0.113.1");
    expect(clientAddress(withHeaders({ "x-forwarded-for": " 198.51.100.1 , 10.0.0.1" }))).toBe("198.51.100.1");
    expect(clientAddress(withHeaders({}))).toBe("unknown");
  });

  it("counts IPv6 clients by their /64, so rotating addresses inside it does not help", () => {
    expect(addressBucket("2001:db8:aa:bb:1:2:3:4")).toBe("2001:db8:aa:bb::/64");
    expect(addressBucket("2001:0DB8:00aa:00bb:ffff::9")).toBe("2001:db8:aa:bb::/64");
    expect(addressBucket("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(addressBucket("2001:db8::1")).toBe(addressBucket("2001:db8:0:0:dead:beef::2"));
    expect(addressBucket("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
    expect(addressBucket("::1")).toBe("0:0:0:0::/64");
    expect(addressBucket("::ffff:203.0.113.5")).toBe("203.0.113.5");
    expect(addressBucket("203.0.113.5")).toBe("203.0.113.5");
  });

  it("refuses sign-ups spread across one IPv6 /64", async () => {
    const { deps } = setup();
    for (let i = 0; i < REGISTER_PER_ADDRESS.max; i += 1) {
      const response = await handleRegister(post("/api/auth/register", { username: `v6user${i}`, password: "long enough" }, `2001:db8:1:2::${i + 1}`), deps);
      expect(response.status).toBe(201);
    }
    const blocked = await handleRegister(post("/api/auth/register", { username: "v6-more", password: "long enough" }, "2001:db8:1:2::ffff"), deps);
    expect(blocked.status).toBe(429);
  });
});

describe("security headers", () => {
  it("are sent on every path and forbid framing", async () => {
    const rules = await nextConfig.headers!();
    const everyPath = rules.find((rule) => rule.source === "/:path*");
    expect(everyPath).toBeDefined();
    const headers = Object.fromEntries(everyPath!.headers.map((header) => [header.key, header.value]));
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
  });

  it("serve the service worker uncached, so a new version always replaces the old", async () => {
    const rules = await nextConfig.headers!();
    const worker = rules.find((rule) => rule.source === "/sw.js");
    const headers = Object.fromEntries(worker!.headers.map((header) => [header.key, header.value]));
    expect(headers["Cache-Control"]).toContain("no-store");
    // Only two rules: everything else gets the shared security headers.
    expect(rules.map((rule) => rule.source)).toEqual(["/:path*", "/sw.js"]);
  });
});
