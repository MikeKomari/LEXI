// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { ProfileDialog } from "@/components/profile/ProfileDialog";
import { useProfile } from "@/components/useProfile";
import { loadProfile } from "@/lib/profile";

function Harness() {
  const profile = useProfile();
  return (
    <>
      <p data-testid="name">{profile?.name ?? "none"}</p>
      {profile === null && <ProfileDialog />}
    </>
  );
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("welcome dialog", () => {
  it("asks for a name on the first visit and saves it locally", async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const start = screen.getByRole("button", { name: "Get started" });
    expect((start as HTMLButtonElement).disabled).toBe(true);

    await user.type(screen.getByLabelText("Your name"), "Mike");
    await user.click(screen.getByRole("button", { name: "Student" }));
    expect(screen.getByRole("button", { name: "Student" }).getAttribute("aria-pressed")).toBe("true");
    await user.click(start);

    expect(loadProfile()).toEqual({ name: "Mike", role: "Student" });
    expect(screen.getByTestId("name").textContent).toBe("Mike");
    expect(screen.queryByRole("button", { name: "Get started" })).toBeNull();
  });

  it("can be skipped, and then does not ask again", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Skip for now" }));

    expect(loadProfile()).toEqual({ name: "", role: "" });
    expect(screen.queryByRole("button", { name: "Skip for now" })).toBeNull();
  });

  it("edits the name and role, and Cancel keeps the old ones", async () => {
    window.localStorage.setItem("lexi-profile", JSON.stringify({ name: "Mike", role: "Student" }));
    const user = userEvent.setup();

    const first = render(<ProfileDialog mode="edit" initial={loadProfile()} />);
    const name = screen.getByLabelText("Your name");
    expect((name as HTMLInputElement).value).toBe("Mike");
    await user.clear(name);
    await user.type(name, "Michael");
    await user.click(screen.getByRole("button", { name: "Student" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(loadProfile()).toEqual({ name: "Michael", role: "" });
    first.unmount();

    render(<ProfileDialog mode="edit" initial={loadProfile()} />);
    await user.type(screen.getByLabelText("Your name"), "zzz");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(loadProfile()).toEqual({ name: "Michael", role: "" });
  });

  it("does not show once a profile exists", () => {
    window.localStorage.setItem("lexi-profile", JSON.stringify({ name: "Mike", role: "" }));
    render(<Harness />);
    expect(screen.queryByRole("button", { name: "Get started" })).toBeNull();
  });
});
