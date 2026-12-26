import type { Metadata } from "next";
import { SearchView } from "@/components/SearchView";

export const metadata: Metadata = {
  title: "Ask my notes",
};

export default function HomePage() {
  return <SearchView />;
}
