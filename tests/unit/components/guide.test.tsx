// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { GuideScreen } from "@/components/guide/GuideScreen";

afterEach(cleanup);

describe("guide", () => {
  it("walks through the four steps, each linking to its screen", () => {
    render(<GuideScreen />);
    const steps = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    expect(steps.slice(0, 4)).toEqual([
      "Capture words as you meet them",
      "Enrich a batch into three languages",
      "Browse and connect your vocabulary",
      "Review a little every day",
    ]);
    expect(screen.getByRole("link", { name: "Open the inbox" }).getAttribute("href")).toBe("/inbox");
    expect(screen.getByRole("link", { name: "Start reviewing" }).getAttribute("href")).toBe("/review");
  });

  it("flips the demo flashcard", async () => {
    const user = userEvent.setup();
    render(<GuideScreen />);
    await user.click(screen.getByRole("button", { name: "学习. Show the answer" }));
    expect(screen.getByRole("button", { name: "学习, xuéxí, study. Show the front" })).toBeTruthy();
  });

  it("moves around the demo link graph", async () => {
    const user = userEvent.setup();
    render(<GuideScreen />);
    expect(screen.getByRole("group", { name: "study and 5 linked words" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /^学校, school\. Shares 学/ }));
    // 校长 is a stored link of 学校; 学习 and 学生 share 学.
    expect(screen.getByRole("group", { name: "school and 3 linked words" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^校长, principal\. Related/ })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Back to 学习" }));
    expect(screen.getByRole("group", { name: "study and 5 linked words" })).toBeTruthy();
  });
});
