import { createHash } from "node:crypto";
import { json } from "./http";
import type { AccountStore } from "./store";

/*
 * Fixed-window rate limits for log in and sign-up, counted in Postgres because
 * every serverless instance has its own memory. A check runs before any scrypt
 * work, so a flood of guesses costs one small query each, not 32 MiB of hashing.
 *
 * Log in is limited per client address and per username. The username limit
 * is what stops a guess spread over many addresses; it counts every attempt,
 * whether or not the account exists, so a refusal says nothing about which
 * usernames are real. Its cost is that someone who knows a username can keep
 * that person locked out for one window at a time; they can still use LEXI
 * signed out, and every device keeps its own copy.
 */

export type RateLimit = { name: string; max: number; windowSeconds: number };

export const LOGIN_PER_ADDRESS: RateLimit = { name: "login-address", max: 20, windowSeconds: 15 * 60 };
export const LOGIN_PER_USERNAME: RateLimit = { name: "login-username", max: 10, windowSeconds: 15 * 60 };
export const REGISTER_PER_ADDRESS: RateLimit = { name: "register-address", max: 5, windowSeconds: 60 * 60 };

/**
 * The caller's address. Vercel sets `x-real-ip` and overwrites
 * `x-forwarded-for`, so both are trustworthy there. A self-hosted container
 * must sit behind a proxy that does the same, or the per-address limits can be
 * dodged by sending a fake header; the per-username limit still holds.
 */
export function clientAddress(request: Request): string {
  const real = request.headers.get("x-real-ip")?.trim();
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const address = real || forwarded;
  return address ? addressBucket(address) : "unknown";
}

/**
 * IPv6 clients usually hold a whole /64 and can pick a fresh address for every
 * request, so they are counted by that /64. IPv4 (including IPv4-mapped IPv6)
 * is counted per address.
 */
export function addressBucket(address: string): string {
  const bare = address.split("%")[0]!.toLowerCase();
  if (!bare.includes(":")) return bare;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(bare);
  if (mapped) return mapped[1]!;

  const [head = "", tail] = bare.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups =
    tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => (group.replace(/^0+(?=.)/, "") || "0"))
    .join(":")}::/64`;
}

export function rateLimitBucket(limit: RateLimit, value: string): Buffer {
  return createHash("sha256").update(`${limit.name}:${value}`).digest();
}

/**
 * Counts one attempt. Returns how many seconds to wait when this attempt is
 * over the limit, or undefined when it may go ahead.
 */
export async function overLimit(
  store: AccountStore,
  limit: RateLimit,
  value: string,
  now: Date,
): Promise<number | undefined> {
  const { count, resetAt } = await store.hitRateLimit(rateLimitBucket(limit, value), limit.windowSeconds, now);
  if (count <= limit.max) return undefined;
  return Math.max(1, Math.ceil((resetAt.getTime() - now.getTime()) / 1000));
}

export function tooManyAttempts(retryAfterSeconds: number): Response {
  const minutes = Math.ceil(retryAfterSeconds / 60);
  const wait = minutes <= 1 ? "a minute" : `${minutes} minutes`;
  return json(
    { error: { code: "rate-limited", message: `Too many attempts. Try again in ${wait}.` } },
    429,
    { "retry-after": String(retryAfterSeconds) },
  );
}
