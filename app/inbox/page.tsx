import type { Metadata } from "next";
import { AppShell } from "@/components/shell/AppShell";
import { InboxScreen } from "@/components/inbox/InboxScreen";

export const metadata: Metadata = {
  title: "Inbox · LEXI",
  description: "Capture Chinese vocabulary before it is enriched into full entries.",
};

export default function InboxPage() {
  return (
    <AppShell>
      <InboxScreen />
    </AppShell>
  );
}
