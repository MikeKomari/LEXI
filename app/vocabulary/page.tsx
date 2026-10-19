import type { Metadata } from "next";
import { VocabularyScreen } from "@/components/vocabulary/VocabularyScreen";

export const metadata: Metadata = {
  title: "Vocabulary · LEXI",
  description: "Browse every concept with its Chinese, Japanese and Korean entries.",
};

export default function VocabularyPage() {
  return <VocabularyScreen />;
}
