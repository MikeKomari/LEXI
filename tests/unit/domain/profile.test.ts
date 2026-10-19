// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NAME_MAX_LENGTH,
  PROFILE_STORAGE_KEY,
  loadProfile,
  parseProfile,
  saveProfile,
  subscribeProfile,
} from "@/lib/profile";

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("local profile", () => {
  it("is null before the welcome is answered", () => {
    expect(loadProfile()).toBeNull();
  });

  it("saves to localStorage, tidied up", () => {
    saveProfile({ name: "  Mike   K ", role: " Student " });
    expect(JSON.parse(window.localStorage.getItem(PROFILE_STORAGE_KEY)!)).toEqual({ name: "Mike K", role: "Student" });
    expect(loadProfile()).toEqual({ name: "Mike K", role: "Student" });
  });

  it("returns the same object until the profile changes", () => {
    saveProfile({ name: "Mike", role: "" });
    expect(loadProfile()).toBe(loadProfile());
  });

  it("caps the name length", () => {
    expect(saveProfile({ name: "x".repeat(100), role: "" }).name).toHaveLength(NAME_MAX_LENGTH);
  });

  it("ignores stored values that are not a profile", () => {
    expect(parseProfile("not json")).toBeNull();
    expect(parseProfile("[]")).toBeNull();
    expect(parseProfile(JSON.stringify({ name: 3 }))).toBeNull();
    expect(parseProfile(JSON.stringify({ name: "Yuki" }))).toEqual({ name: "Yuki", role: "" });
  });

  it("notifies subscribers on save", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeProfile(listener);
    saveProfile({ name: "Mike", role: "" });
    unsubscribe();
    saveProfile({ name: "Mia", role: "" });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps the profile for the visit when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    saveProfile({ name: "Mike", role: "" });
    expect(loadProfile()).toEqual({ name: "Mike", role: "" });
  });
});
