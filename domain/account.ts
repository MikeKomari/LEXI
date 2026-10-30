/*
 * The rules for an account's username and password. They live in the domain
 * so the sign-in form and the server reject the same things with the same
 * words.
 */

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 32;
export const PASSWORD_MIN_LENGTH = 8;
/** Long enough for any passphrase, short enough that hashing it costs nothing extra. */
export const PASSWORD_MAX_LENGTH = 200;

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]*$/;

export type Credentials = {
  username: string;
  password: string;
};

export type CredentialsResult =
  | { ok: true; value: Credentials }
  | { ok: false; field: "username" | "password"; message: string };

/** Usernames compare without case or surrounding spaces, so "Mike " and "mike" are one account. */
export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function usernameProblem(username: string): string | null {
  if (username.length < USERNAME_MIN_LENGTH || username.length > USERNAME_MAX_LENGTH) {
    return `Use ${USERNAME_MIN_LENGTH} to ${USERNAME_MAX_LENGTH} characters.`;
  }
  if (!USERNAME_PATTERN.test(username)) {
    return "Use letters, numbers, dots, dashes or underscores, starting with a letter or number.";
  }
  return null;
}

export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
  }
  return null;
}

/** Checks the shape only. Whether the account exists or the password matches is the server's job. */
export function parseCredentials(raw: unknown): CredentialsResult {
  const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const username = typeof source.username === "string" ? normalizeUsername(source.username) : "";
  const password = typeof source.password === "string" ? source.password : "";

  const badUsername = usernameProblem(username);
  if (badUsername) return { ok: false, field: "username", message: badUsername };
  const badPassword = passwordProblem(password);
  if (badPassword) return { ok: false, field: "password", message: badPassword };
  return { ok: true, value: { username, password } };
}
