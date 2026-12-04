/*
 * Without this request the browser treats LEXI's IndexedDB as "best effort"
 * storage it may delete: Safari after about seven days without a visit
 * (unless LEXI is on the home screen), others when the disk runs low. Asking
 * marks it persistent where the browser agrees. Chrome decides silently from
 * engagement, Safari mostly grants it to home-screen web apps, and Firefox
 * shows a one-time prompt. LEXI keeps working either way.
 */

export type PersistOutcome = "already" | "granted" | "refused" | "unsupported";

type StorageLike = Pick<StorageManager, "persist" | "persisted">;

export async function requestPersistentStorage(
  storage: StorageLike | undefined = typeof navigator === "undefined" ? undefined : navigator.storage,
): Promise<PersistOutcome> {
  if (!storage || typeof storage.persist !== "function" || typeof storage.persisted !== "function") {
    return "unsupported";
  }
  try {
    if (await storage.persisted()) return "already";
    return (await storage.persist()) ? "granted" : "refused";
  } catch {
    // Some private modes throw instead of answering; nothing more can be done.
    return "refused";
  }
}
