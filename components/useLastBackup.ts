"use client";

import { useSyncExternalStore } from "react";
import { loadLastBackup, subscribeLastBackup } from "@/lib/last-backup";

/**
 * When a backup was last downloaded here. `undefined` means not known yet: the
 * server render cannot see localStorage, so no reminder may show until the
 * client has read it. `null` means never.
 */
export function useLastBackup(): string | null | undefined {
  return useSyncExternalStore(subscribeLastBackup, loadLastBackup, () => undefined);
}
