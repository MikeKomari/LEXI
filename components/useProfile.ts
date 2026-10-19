"use client";

import { useSyncExternalStore } from "react";
import { loadProfile, subscribeProfile, type Profile } from "@/lib/profile";

/**
 * The local profile. `undefined` means not known yet: the server render and
 * hydration cannot see localStorage, so nothing profile-specific (such as the
 * welcome dialog) may show until the client has read it. `null` means the
 * person has not answered the welcome yet.
 */
export function useProfile(): Profile | null | undefined {
  return useSyncExternalStore(subscribeProfile, loadProfile, () => undefined);
}
