import type { Metadata } from "next";
import { ExplainView } from "@/components/ExplainView";

export const metadata: Metadata = {
  title: "Why this answer",
};

export default async function ExplainPage({
  params,
}: {
  params: Promise<{ traceId: string }>;
}) {
  const { traceId } = await params;
  return <ExplainView traceId={traceId} />;
}
