import type { Metadata } from "next";
import { AppShell } from "@/components/shell/AppShell";
import { EnrichmentScreen } from "@/components/enrich/EnrichmentScreen";

export const metadata: Metadata = {
  title: "Enrich · LEXI",
  description: "Turn captured Chinese vocabulary into full Chinese, Japanese and Korean entries.",
};

export default function EnrichPage() {
  return (
    <AppShell>
      <EnrichmentScreen />
    </AppShell>
  );
}
