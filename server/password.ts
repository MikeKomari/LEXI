import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

/*
 * Passwords are stored as scrypt hashes from Node's own crypto, so there is no
 * native dependency to build on the host. The parameters travel inside the
 * stored string, which lets them be raised later without breaking old hashes.
 *
 *   scrypt$<N>$<r>$<p>$<salt base64>$<key base64>
 */

const COST = { N: 2 ** 15, r: 8, p: 1 } as const;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
// scrypt needs 128 * N * r bytes; the default 32 MiB ceiling is exactly that, so leave headroom.
const MAX_MEMORY = 64 * 1024 * 1024;

function derive(password: string, salt: Buffer, length: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password.normalize("NFKC"), salt, length, { ...options, maxmem: MAX_MEMORY }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, KEY_LENGTH, COST);
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, saltText, keyText] = stored.split("$");
  if (scheme !== "scrypt" || !saltText || !keyText) return false;
  const expected = Buffer.from(keyText, "base64");
  const options = { N: Number(n), r: Number(r), p: Number(p) };
  if (!Object.values(options).every(Number.isSafeInteger) || expected.length === 0) return false;

  const actual = await derive(password, Buffer.from(saltText, "base64"), expected.length, options);
  return timingSafeEqual(actual, expected);
}

// Hashed when the module loads, so even the first unknown-username login on a
// fresh server costs one scrypt run, not two.
const decoy = hashPassword("lexi-decoy-password");

/**
 * Spends as long as a real check does, so an unknown username answers no
 * faster than a wrong password and response times do not list accounts.
 */
export async function verifyAgainstDecoy(password: string): Promise<false> {
  await verifyPassword(password, await decoy);
  return false;
}
