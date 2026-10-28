import { describe, expect, it } from "vitest";
import { normalizeUsername, parseCredentials } from "@/domain/account";

describe("account credentials", () => {
  it("normalises the username so case and spaces do not make a second account", () => {
    expect(normalizeUsername("  Mike.K ")).toBe("mike.k");
    expect(parseCredentials({ username: " Mike ", password: "long enough" })).toEqual({
      ok: true,
      value: { username: "mike", password: "long enough" },
    });
  });

  it("keeps the password exactly as typed", () => {
    const result = parseCredentials({ username: "mike", password: "  spaced out  " });
    expect(result.ok && result.value.password).toBe("  spaced out  ");
  });

  it("rejects usernames that are too short, too long or use other characters", () => {
    for (const username of ["ab", "a".repeat(33), "mi ke", "_mike", "mïke", "小明"]) {
      expect(parseCredentials({ username, password: "long enough" })).toMatchObject({ ok: false, field: "username" });
    }
  });

  it("rejects short and absurdly long passwords", () => {
    expect(parseCredentials({ username: "mike", password: "short" })).toMatchObject({ ok: false, field: "password" });
    expect(parseCredentials({ username: "mike", password: "x".repeat(201) })).toMatchObject({
      ok: false,
      field: "password",
    });
  });

  it("treats a missing or non-object body as an empty username", () => {
    expect(parseCredentials(null)).toMatchObject({ ok: false, field: "username" });
    expect(parseCredentials({ username: 42, password: ["x"] })).toMatchObject({ ok: false, field: "username" });
  });
});
