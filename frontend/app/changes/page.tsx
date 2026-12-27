import type { Metadata } from "next";
import { ChangesView } from "@/components/ChangesView";

export const metadata: Metadata = {
  title: "What changed",
};

export default function ChangesPage() {
  return <ChangesView />;
}
