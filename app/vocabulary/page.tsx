import type { Metadata } from "next";
import { AppShell } from "@/components/shell/AppShell";
import { VocabularyScreen } from "@/components/vocabulary/VocabularyScreen";

export const metadata: Metadata = {
  title: "Vocabulary · LEXI",
  description: "Browse every concept with its Chinese, Japanese and Korean entries.",
};

export default function VocabularyPage() {
  return (
    <AppShell>
      <VocabularyScreen />
    </AppShell>
  );
}
