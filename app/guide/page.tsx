import type { Metadata } from "next";
import { GuideScreen } from "@/components/guide/GuideScreen";

export const metadata: Metadata = {
  title: "How LEXI works · LEXI",
  description: "A short guide to capturing, enriching, browsing and reviewing vocabulary in LEXI.",
};

export default function GuidePage() {
  return <GuideScreen />;
}
