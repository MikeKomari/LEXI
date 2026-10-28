// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountButton } from "@/components/account/AccountButton";
import { AccountProvider } from "@/components/account/AccountProvider";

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
