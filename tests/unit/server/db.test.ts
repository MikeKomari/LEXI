import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { connectionConfig } from "@/server/db";

const PEM = "-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n";

describe("database connection config", () => {
  it("verifies the server against the CA by default and strips the libpq-only parameters", () => {
    const config = connectionConfig("postgresql://app:pw@db.example:6432/appdb?sslmode=verify-full", PEM);
    expect(config.connectionString).toBe("postgresql://app:pw@db.example:6432/appdb");
    expect(config.ssl).toEqual({ rejectUnauthorized: true, ca: PEM });
  });

  it("accepts the CA as PEM text with escaped newlines, the way a dashboard stores it", () => {
    const config = connectionConfig("postgresql://app:pw@db.example/appdb", PEM.replace(/\n/g, "\\n"));
    expect(config.ssl).toEqual({ rejectUnauthorized: true, ca: PEM });
  });

  it("reads the CA from the sslrootcert path in the URL", () => {
    const file = join(mkdtempSync(join(tmpdir(), "lexi-ca-")), "ca.crt");
    writeFileSync(file, PEM);
    const config = connectionConfig(`postgresql://app:pw@db.example/appdb?sslrootcert=${encodeURIComponent(file)}`);
    expect(config.ssl).toEqual({ rejectUnauthorized: true, ca: PEM });
    expect(config.connectionString).toBe("postgresql://app:pw@db.example/appdb");
  });

  it("encrypts without verifying for sslmode=require, which only an SSH tunnel should use", () => {
    expect(connectionConfig("postgresql://app:pw@127.0.0.1:16432/appdb?sslmode=require").ssl).toEqual({
      rejectUnauthorized: false,
    });
  });

  it("turns TLS off only when asked", () => {
    expect(connectionConfig("postgresql://app:pw@localhost/appdb?sslmode=disable").ssl).toBe(false);
  });
});
