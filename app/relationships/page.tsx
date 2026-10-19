import type { Metadata } from "next";
import { RelationshipsScreen } from "@/components/relationships/RelationshipsScreen";

export const metadata: Metadata = {
  title: "Relationships · LEXI",
  description: "Typed links between LEXI concepts.",
};

export default function RelationshipsPage() {
  return <RelationshipsScreen />;
}
