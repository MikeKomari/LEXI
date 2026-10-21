import type { Metadata } from "next";
import { TransferScreen } from "@/components/transfer/TransferScreen";

export const metadata: Metadata = {
  title: "Import and export · LEXI",
  description: "Back up everything LEXI stores in this browser, or restore a backup file.",
};

export default function TransferPage() {
  return <TransferScreen />;
}
