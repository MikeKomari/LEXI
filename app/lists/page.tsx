import type { Metadata } from "next";
import { ListsScreen } from "@/components/lists/ListsScreen";

export const metadata: Metadata = {
  title: "Lists · LEXI",
  description: "Your own lists of words, to study one group at a time.",
};

export default function ListsPage() {
  return <ListsScreen />;
}
