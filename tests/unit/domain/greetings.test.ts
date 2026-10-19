import { describe, expect, it } from "vitest";
import { GREETINGS, dayPeriod, fillName, pickGreeting } from "@/lib/greetings";

const HOUR = 60 * 60 * 1000;

describe("dashboard greetings", () => {
  it("has at least 25 lines in zh, ja, ko and a few in English, each naming the reader", () => {
    expect(GREETINGS.length).toBeGreaterThanOrEqual(25);
    expect(new Set(GREETINGS.map((greeting) => greeting.language))).toEqual(new Set(["zh", "ja", "ko", "en"]));
    for (const greeting of GREETINGS) {
      expect(greeting.text).toContain("{name}");
      // Every non-English line carries an English gloss.
      if (greeting.language !== "en") expect(greeting.gloss).toContain("{name}");
    }
  });

  it("stays the same within a three-hour window, so a reload does not change it", () => {
    const start = new Date(2026, 9, 19, 9, 0);
    const windowStart = new Date(Math.floor(start.getTime() / (3 * HOUR)) * 3 * HOUR);
    const a = pickGreeting(new Date(windowStart.getTime() + 5 * 60 * 1000));
    const b = pickGreeting(new Date(windowStart.getTime() + 2 * HOUR));
    if (dayPeriod(new Date(windowStart.getTime() + 5 * 60 * 1000)) === dayPeriod(new Date(windowStart.getTime() + 2 * HOUR))) {
      expect(b).toBe(a);
    }
  });

  it("almost never shows the same line in two windows in a row, and varies over a week", () => {
    const start = new Date(2026, 9, 19, 0, 30).getTime();
    let previous = pickGreeting(new Date(start));
    let repeats = 0;
    const seen = new Set<string>();
    for (let step = 1; step <= 1000; step++) {
      const current = pickGreeting(new Date(start + step * 3 * HOUR));
      if (current === previous) repeats += 1;
      if (step <= 56) seen.add(current.text);
      previous = current;
    }
    // A repeat needs the previous window to have been bumped onto the same line.
    expect(repeats).toBeLessThan(20);
    // A week has 56 windows; most of the pool shows up.
    expect(seen.size).toBeGreaterThan(15);
  });

  it("matches the time of day", () => {
    const lunch = pickGreeting(new Date(2026, 9, 19, 12, 15));
    expect(lunch.periods.length === 0 || lunch.periods.includes("midday")).toBe(true);
    const night = pickGreeting(new Date(2026, 9, 19, 2, 0));
    expect(night.periods.length === 0 || night.periods.includes("lateNight")).toBe(true);
  });

  it("fills in the name", () => {
    expect(fillName("夜猫子，{name}？", "Mike")).toBe("夜猫子，Mike？");
  });

  it("drops the name and its comma when there is no name", () => {
    expect(fillName("夜猫子，{name}？", "")).toBe("夜猫子？");
    expect(fillName("Morning, {name}. Coffee first?", "")).toBe("Morning. Coffee first?");
    expect(fillName("継続は力なり、{name}", "")).toBe("継続は力なり");
    for (const greeting of GREETINGS) {
      expect(fillName(greeting.text, "")).not.toMatch(/\{name\}|[,，、]\s*[?？!！.]?$/);
    }
  });
});
