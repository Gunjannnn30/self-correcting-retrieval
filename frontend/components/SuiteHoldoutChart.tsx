import type { DecisionRecord } from "@/lib/types";
import { formatDate } from "@/lib/format";

export function SuiteHoldoutChart({ decisions }: { decisions: DecisionRecord[] }) {
  const ordered = [...decisions].reverse();
  if (ordered.length === 0) {
    return (
      <div className="border border-[#d4d4ce] bg-[#f7f7f5] p-5 text-sm text-[#525250]">
        No decision points recorded yet.
      </div>
    );
  }

  const width = 760;
  const height = 220;
  const padL = 48;
  const padR = 48;
  const padT = 22;
  const padB = 34;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxSuite = Math.max(10, ...ordered.map((d) => d.suite_size)) * 1.15;
  const xFor = (i: number) =>
    ordered.length === 1 ? padL + innerW / 2 : padL + (i / (ordered.length - 1)) * innerW;
  const ySuite = (v: number) => padT + innerH - (v / maxSuite) * innerH;
  const yHold = (v: number) => padT + innerH - Math.min(1, Math.max(0, v)) * innerH;

  const suitePoints = ordered.map((d, i) => `${xFor(i)},${ySuite(d.suite_size)}`).join(" ");
  const holdPoints = ordered
    .filter((d) => d.holdout_mrr !== null)
    .map((d, i) => `${xFor(i)},${yHold(d.holdout_mrr ?? 0)}`)
    .join(" ");

  return (
    <figure className="border border-[#d4d4ce] bg-white p-4">
      <figcaption className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[#111111]">
          Suite size against holdout MRR
        </span>
        <span className="text-[#525250]">
          solid: suite size (left) &middot; dashed: holdout MRR (right, 0 to 1)
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label="Chart showing regression suite size as a solid line and holdout MRR as a dashed line"
      >
        <line x1={padL} y1={padT + innerH} x2={padL + innerW} y2={padT + innerH} stroke="#111111" strokeWidth="1" />
        <line x1={padL} y1={padT} x2={padL} y2={padT + innerH} stroke="#d4d4ce" strokeWidth="1" />
        <line x1={padL + innerW} y1={padT} x2={padL + innerW} y2={padT + innerH} stroke="#d4d4ce" strokeWidth="1" />

        <text x={padL - 8} y={padT + 4} textAnchor="end" fontSize="11" fill="#525250">
          {Math.round(maxSuite)}
        </text>
        <text x={padL - 8} y={padT + innerH} textAnchor="end" fontSize="11" fill="#525250">
          0
        </text>
        <text x={padL + innerW + 8} y={padT + 4} textAnchor="start" fontSize="11" fill="#525250">
          1.00
        </text>
        <text x={padL + innerW + 8} y={padT + innerH} textAnchor="start" fontSize="11" fill="#525250">
          0.00
        </text>

        {ordered.length > 1 ? (
          <polyline fill="none" stroke="#111111" strokeWidth="2.2" points={suitePoints} />
        ) : null}
        {ordered.map((d, i) => (
          <circle key={`s-${d.decision_id}`} cx={xFor(i)} cy={ySuite(d.suite_size)} r="3.5" fill="#111111" />
        ))}

        {holdPoints ? (
          <polyline
            fill="none"
            stroke="#525250"
            strokeWidth="2"
            strokeDasharray="6 4"
            points={holdPoints}
          />
        ) : null}
        {ordered.map((d, i) =>
          d.holdout_mrr !== null ? (
            <rect
              key={`h-${d.decision_id}`}
              x={xFor(i) - 3}
              y={yHold(d.holdout_mrr) - 3}
              width="6"
              height="6"
              fill="#525250"
            />
          ) : null
        )}

        {ordered.map((d, i) => (
          <text
            key={`x-${d.decision_id}`}
            x={xFor(i)}
            y={height - 10}
            textAnchor="middle"
            fontSize="10"
            fill="#525250"
          >
            {formatDate(d.created_at)}
          </text>
        ))}
      </svg>
      <p className="mt-2 text-xs italic text-[#525250]">
        A widening gap where suite size grows while holdout MRR falls is the overfitting alarm.
      </p>
    </figure>
  );
}
