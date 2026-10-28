"use client";

import { useState } from "react";
import { IconButton } from "../ui/IconButton";
import type { IconName } from "../ui/Icon";
import { AccountDialog } from "./AccountDialog";
import { useAccount, type AccountState } from "./AccountProvider";

function describe(state: AccountState): { icon: IconName; label: string } {
  switch (state.status) {
    case "signed-in":
      return { icon: "cloud-check", label: `Account: ${state.account.username}` };
    case "unavailable":
      return { icon: "cloud-off", label: "Account server unreachable" };
    default:
      return { icon: "cloud", label: "Log in to sync your words" };
  }
}

/** The header's way into the account dialog; its icon says whether you are signed in. */
export function AccountButton() {
  const { state } = useAccount();
  const [open, setOpen] = useState(false);
  const { icon, label } = describe(state);

  return (
    <>
      <IconButton icon={icon} label={label} onClick={() => setOpen(true)} />
      {open && <AccountDialog onDone={() => setOpen(false)} />}
    </>
  );
}
