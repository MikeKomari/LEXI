"use client";

import { useState } from "react";
import { IconButton } from "../ui/IconButton";
import type { IconName } from "../ui/Icon";
import { AccountDialog } from "./AccountDialog";
import { useAccount, type AccountState, type SyncStatus } from "./AccountProvider";

function describe(state: AccountState, sync: SyncStatus): { icon: IconName; label: string } {
  switch (state.status) {
    case "signed-in":
      if (sync.phase === "error") return { icon: "cloud-alert", label: `Account: ${state.account.username}. Sync failed` };
      if (sync.phase === "needs-choice") {
        return { icon: "cloud-alert", label: `Account: ${state.account.username}. Sync paused` };
      }
      if (sync.phase === "syncing") return { icon: "cloud", label: `Account: ${state.account.username}. Syncing` };
      return { icon: "cloud-check", label: `Account: ${state.account.username}` };
    case "unavailable":
      return { icon: "cloud-off", label: "Account server unreachable" };
    default:
      return { icon: "cloud", label: "Log in to sync your words" };
  }
}

/** The header's way into the account dialog; its icon says whether you are signed in and synced. */
export function AccountButton() {
  const { state, sync } = useAccount();
  const [open, setOpen] = useState(false);
  const { icon, label } = describe(state, sync);

  return (
    <>
      <IconButton icon={icon} label={label} onClick={() => setOpen(true)} />
      {open && <AccountDialog onDone={() => setOpen(false)} />}
    </>
  );
}
