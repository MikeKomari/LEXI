// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RecallCard } from "@/components/dashboard/RecallCard";

afterEach(cleanup);

describe("the recall rate card", () => {
  it("waits for enough reviews before showing a rate", () => {
    render(<RecallCard recall={{ reviews: 12, recalled: 11, rate: null }} />);
    expect(screen.getByText(/Not enough reviews yet: 12 of 50/)).toBeTruthy();
  });

  it("shows a healthy rate without advice to slow down", () => {
    render(<RecallCard recall={{ reviews: 200, recalled: 180, rate: 0.9 }} />);
    expect(screen.getByText("90%")).toBeTruthy();
    expect(screen.getByText("180 of 200 remembered")).toBeTruthy();
    expect(screen.queryByText(/Below 80%/)).toBeNull();
  });

  it("suggests fewer new cards when the rate is below 80%", () => {
    render(<RecallCard recall={{ reviews: 100, recalled: 72, rate: 0.72 }} />);
    expect(screen.getByText("72%")).toBeTruthy();
    expect(screen.getByText(/Below 80%: try fewer new cards a day/)).toBeTruthy();
  });
});
