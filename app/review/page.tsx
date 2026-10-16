import type { Metadata } from "next";
import { AppShell } from "@/components/shell/AppShell";
import { FlashcardReview } from "@/components/review/FlashcardReview";

export const metadata: Metadata = {
  title: "Flashcard Review · LEXI",
  description: "Spaced repetition flashcard review for Chinese, Japanese and Korean vocabulary.",
};

export default function ReviewPage() {
  return (
    <AppShell>
      <FlashcardReview />
    </AppShell>
  );
}
