// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountButton } from "@/components/account/AccountButton";
import { AccountProvider } from "@/components/account/AccountProvider";
import { DatabaseProvider } from "@/components/DatabaseProvider";
import { describeSyncTime } from "@/components/account/SyncSection";
import type { SyncRemote } from "@/application/sync";
import { LINKED_ACCOUNT_KEY, SYNC_MARK_KEY } from "@/lib/sync-mark";
import { exportBackup } from "@/application/backup";
import { openLexiDatabase } from "@/infrastructure/indexeddb/database";
import { CONCEPT } from "../../fixtures/vocabulary";

type Route = (init: RequestInit | undefined) => { status: number; body: unknown };

/** Answers fetch from a table of routes, and records what was sent. */
function stubServer(routes: Record<string, Route>) {
  const calls: { path: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      calls.push({ path, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      const route = routes[path];
      if (!route) throw new TypeError("Failed to fetch");
      const { status, body } = route(init);
      return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    }),
  );
  return calls;
}

const MIKE = { id: "a1", username: "mike" };

function renderButton() {
  return render(
    <AccountProvider>
      <AccountButton />
    </AccountProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("account dialog", () => {
  it("logs in and then shows who is signed in", async () => {
    const calls = stubServer({
      "/api/auth/session": () => ({ status: 200, body: { account: null, signupCodeRequired: false } }),
      "/api/auth/login": () => ({ status: 200, body: { account: MIKE } }),
    });
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "Log in to sync your words" }));
    await user.type(screen.getByLabelText("Username"), "mike");
    await user.type(screen.getByLabelText("Password"), "long enough");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByText("mike")).toBeTruthy();
    expect(calls.find((call) => call.path === "/api/auth/login")?.body).toEqual({
      username: "mike",
      password: "long enough",
    });
    expect(screen.getByRole("button", { name: "Account: mike" })).toBeTruthy();
  });

  it("shows the server's message when the password is wrong", async () => {
    stubServer({
      "/api/auth/session": () => ({ status: 200, body: { account: null, signupCodeRequired: false } }),
      "/api/auth/login": () => ({
        status: 401,
        body: { error: { code: "invalid-credentials", message: "Wrong username or password." } },
      }),
    });
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "Log in to sync your words" }));
    await user.type(screen.getByLabelText("Username"), "mike");
    await user.type(screen.getByLabelText("Password"), "not it at all");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Wrong username or password.");
  });

  it("asks for the sign-up code only when the server requires one", async () => {
    const calls = stubServer({
      "/api/auth/session": () => ({ status: 200, body: { account: null, signupCodeRequired: true } }),
      "/api/auth/register": () => ({ status: 201, body: { account: MIKE } }),
    });
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "Log in to sync your words" }));
    expect(screen.queryByLabelText("Sign-up code")).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Create account" }));
    await user.type(screen.getByLabelText("Username"), "mike");
    await user.type(screen.getByLabelText(/^Password/), "long enough");
    await user.type(screen.getByLabelText("Sign-up code"), "open-sesame");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("mike")).toBeTruthy();
    expect(calls.find((call) => call.path === "/api/auth/register")?.body).toEqual({
      username: "mike",
      password: "long enough",
      code: "open-sesame",
    });
  });

  it("logs out and returns to the log-in form", async () => {
    stubServer({
      "/api/auth/session": () => ({ status: 200, body: { account: MIKE, signupCodeRequired: false } }),
      "/api/auth/logout": () => ({ status: 200, body: { account: null } }),
    });
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "Account: mike" }));
    await user.click(screen.getByRole("button", { name: "Log out" }));

    expect(await screen.findByLabelText("Username")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Log in to sync your words" })).toBeTruthy();
  });

  it("keeps the app usable when the account server cannot be reached", async () => {
    stubServer({});
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "Account server unreachable" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Could not reach the account server/);
    expect(screen.queryByLabelText("Username")).toBeNull();
  });
});

describe("syncing", () => {
  function renderSyncing(remote: SyncRemote, databaseName = `lexi-account-${crypto.randomUUID()}`) {
    return render(
      <DatabaseProvider databaseName={databaseName}>
        <AccountProvider remote={remote}>
          <AccountButton />
        </AccountProvider>
      </DatabaseProvider>,
    );
  }

  it("syncs on sign-in and shows when, remembering the revision on this device", async () => {
    stubServer({
      "/api/auth/session": () => ({ status: 200, body: { account: MIKE, signupCodeRequired: false } }),
    });
    const remote: SyncRemote = {
      pull: vi.fn(async () => ({ revision: 0 })),
      push: vi.fn(async () => ({ ok: true as const, revision: 1 })),
    };
    const user = userEvent.setup();
    renderSyncing(remote);

    await user.click(await screen.findByRole("button", { name: "Account: mike" }));
    expect((await screen.findByText("Synced just now.")).getAttribute("role")).toBe("status");
    expect(remote.pull).toHaveBeenCalledWith(null);
    // An empty browser on an empty account has nothing to upload.
    expect(remote.push).not.toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem(SYNC_MARK_KEY) ?? "{}")).toMatchObject({ accountId: "a1", revision: 0 });
  });

  it("shows a failed sync and lets the person try again", async () => {
    stubServer({
      "/api/auth/session": () => ({ status: 200, body: { account: MIKE, signupCodeRequired: false } }),
    });
    let fail = true;
    const remote: SyncRemote = {
      pull: vi.fn(async () => {
        if (fail) throw new Error("Could not reach the account server.");
        return { revision: 0 };
      }),
      push: vi.fn(async () => ({ ok: true as const, revision: 1 })),
    };
    const user = userEvent.setup();
    renderSyncing(remote);

    await user.click(await screen.findByRole("button", { name: /Account: mike/ }));
    expect((await screen.findByRole("alert")).textContent).toBe("Could not reach the account server.");
    fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Synced just now.")).toBeTruthy();
  });

  async function browserWithWords(): Promise<string> {
    const name = `lexi-account-${crypto.randomUUID()}`;
    const db = await openLexiDatabase({ name });
    await db.run(async (stores) => {
      await stores.concepts.put(CONCEPT);
    });
    db.close();
    window.localStorage.setItem(LINKED_ACCOUNT_KEY, "someone-else");
    return name;
  }

  async function wordsIn(name: string): Promise<number> {
    const db = await openLexiDatabase({ name });
    const backup = await exportBackup(db);
    db.close();
    return backup.concepts.length;
  }

  it("asks before pouring another account's words into this one, then merges when told", async () => {
    stubServer({
      "/api/auth/session": () => ({ status: 200, body: { account: MIKE, signupCodeRequired: false } }),
    });
    const remote: SyncRemote = {
      pull: vi.fn(async () => ({ revision: 0 })),
      push: vi.fn(async () => ({ ok: true as const, revision: 1 })),
    };
    const name = await browserWithWords();
    const user = userEvent.setup();
    renderSyncing(remote, name);

    await user.click(await screen.findByRole("button", { name: "Account: mike. Sync paused" }));
    expect(screen.getByRole("alert").textContent).toBe("This browser holds words from a different account.");
    expect(remote.pull).not.toHaveBeenCalled();
    expect(remote.push).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Bring them into mike" }));
    expect(await screen.findByText("Synced just now.")).toBeTruthy();
    expect(remote.push).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(LINKED_ACCOUNT_KEY)).toBe("a1");
    expect(await wordsIn(name)).toBe(1);
  });

  it("replaces this browser's words with the account's when told", async () => {
    stubServer({
      "/api/auth/session": () => ({ status: 200, body: { account: MIKE, signupCodeRequired: false } }),
    });
    const remote: SyncRemote = {
      pull: vi.fn(async () => ({ revision: 0 })),
      push: vi.fn(async () => ({ ok: true as const, revision: 1 })),
    };
    const name = await browserWithWords();
    const user = userEvent.setup();
    renderSyncing(remote, name);

    await user.click(await screen.findByRole("button", { name: "Account: mike. Sync paused" }));
    await user.click(screen.getByRole("button", { name: "Replace with mike's words" }));
    expect(await screen.findByText("Synced just now.")).toBeTruthy();
    expect(remote.push).not.toHaveBeenCalled();
    expect(await wordsIn(name)).toBe(0);
  });

  it("describes how long ago the last sync was", () => {
    const now = new Date("2026-10-28T12:00:00");
    expect(describeSyncTime(new Date("2026-10-28T11:59:30").toISOString(), now)).toBe("just now");
    expect(describeSyncTime(new Date("2026-10-28T11:59:00").toISOString(), now)).toBe("a minute ago");
    expect(describeSyncTime(new Date("2026-10-28T11:45:00").toISOString(), now)).toBe("15 minutes ago");
    expect(describeSyncTime(new Date("2026-10-28T09:05:00").toISOString(), now)).toMatch(/^at /);
    expect(describeSyncTime(new Date("2026-10-26T09:05:00").toISOString(), now)).toMatch(/^on /);
  });
});
