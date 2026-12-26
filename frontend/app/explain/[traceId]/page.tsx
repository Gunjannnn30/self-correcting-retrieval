import { ExplainView } from "@/components/ExplainView";

export default async function ExplainPage({
  params,
}: {
  params: Promise<{ traceId: string }>;
}) {
  const { traceId } = await params;
  return <ExplainView traceId={traceId} />;
}
