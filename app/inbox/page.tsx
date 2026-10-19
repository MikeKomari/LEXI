import type { Metadata } from "next";
import { InboxScreen } from "@/components/inbox/InboxScreen";

export const metadata: Metadata = {
  title: "Inbox · LEXI",
  description: "Capture Chinese vocabulary before it is enriched into full entries.",
};

export default function InboxPage() {
  return <InboxScreen />;
}
