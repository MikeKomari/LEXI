"use client";

/*
 * A header button can ask a screen to focus one of its fields ("new capture"
 * focuses the inbox composer). The request may be made before the target
 * screen has mounted, because it comes with a navigation, so it is kept until
 * a screen claims it rather than sent only as a one-off event that nobody is
 * listening for yet.
 */

export type FocusTarget = "capture" | "search";

const EVENT = "lexi:focus-request";
// Long enough for a navigation to mount the screen; short enough that an
// abandoned request does not steal focus on some later visit.
const PENDING_MS = 3000;
let pending: FocusTarget | null = null;
let expiry: ReturnType<typeof setTimeout> | undefined;

export function requestFocus(target: FocusTarget): void {
  pending = target;
  clearTimeout(expiry);
  expiry = setTimeout(() => {
    pending = null;
  }, PENDING_MS);
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** Calls `focus` now if `target` is pending, and on every later request for it. Returns a cleanup. */
export function onFocusRequest(target: FocusTarget, focus: () => void): () => void {
  function claim() {
    if (pending !== target) return;
    pending = null;
    // Wait a frame so the field exists and the page transition has painted.
    window.requestAnimationFrame(focus);
  }

  claim();
  window.addEventListener(EVENT, claim);
  return () => window.removeEventListener(EVENT, claim);
}
