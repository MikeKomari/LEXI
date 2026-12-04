import { describe, expect, it, vi } from "vitest";
import { requestPersistentStorage } from "@/lib/persistent-storage";

function storage(persisted: boolean, grant: boolean) {
  return { persisted: vi.fn(async () => persisted), persist: vi.fn(async () => grant) };
}

describe("requestPersistentStorage", () => {
  it("asks once when the data is not yet persistent", async () => {
    const granted = storage(false, true);
    expect(await requestPersistentStorage(granted)).toBe("granted");
    expect(granted.persist).toHaveBeenCalledTimes(1);

    expect(await requestPersistentStorage(storage(false, false))).toBe("refused");
  });

  it("does not ask again when the browser already keeps the data", async () => {
    const kept = storage(true, true);
    expect(await requestPersistentStorage(kept)).toBe("already");
    expect(kept.persist).not.toHaveBeenCalled();
  });

  it("copes with browsers that lack the API or throw", async () => {
    expect(await requestPersistentStorage(undefined)).toBe("unsupported");
    const throwing = { persisted: async () => false, persist: async () => Promise.reject(new Error("private mode")) };
    expect(await requestPersistentStorage(throwing)).toBe("refused");
  });
});
