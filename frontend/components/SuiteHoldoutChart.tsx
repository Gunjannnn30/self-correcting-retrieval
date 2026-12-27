import type { DecisionRecord } from "@/lib/types";
import { formatDate } from "@/lib/format";

export function SuiteHoldoutChart({ decisions }: { decisions: DecisionRecord[] }) {
  const ordered = [...decisions].reverse();
  if (ordered.length === 0) {
    return (
      <div className="rounded-card border border-line bg-panel/60 p-5 text-sm text-muted">
        No decision points recorded yet.
      </div>
    );
  }

  const width = 760;
  const panelH = 104;
  const gap = 46;
  const padL = 44;
  const padR = 52;
  const padT = 10;
  const innerW = width - padL - padR;
  const height = padT + panelH * 2 + gap + 30;

  const maxSuite = Math.max(10, ...ordered.map((d) => d.suite_size)) * 1.12;
  const xFor = (i: number) =>
    ordered.length === 1 ? padL + innerW / 2 : padL + (i / (ordered.length - 1)) * innerW;

  const topY = padT;
  const bottomY = padT + panelH + gap;
  const ySuite = (v: number) => topY + panelH - (v / maxSuite) * panelH;
  const yHold = (v: number) => bottomY + panelH - Math.min(1, Math.max(0, v)) * panelH;

  const suitePoints = ordered.map((d, i) => `${xFor(i)},${ySuite(d.suite_size)}`).join(" ");
  const suiteArea = `${padL},${topY + panelH} ${suitePoints} ${padL + innerW},${topY + panelH}`;

  const holdRows = ordered
    .map((d, i) => ({ i, v: d.holdout_mrr }))
    .filter((r): r is { i: number; v: number } => r.v !== null);

  const holdSegments: string[] = [];
  let current: string[] = [];
  ordered.forEach((d, i) => {
    if (d.holdout_mrr === null) {
      if (current.length > 1) holdSegments.push(current.join(" "));
      current = [];
      return;
    }
    current.push(`${xFor(i)},${yHold(d.holdout_mrr)}`);
  });
  if (current.length > 1) holdSegments.push(current.join(" "));

  return (
    <figure className="rounded-card border border-line bg-panel/60 p-5">
      <figcaption className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[15px] font-semibold text-ink">Suite size against holdout MRR</span>
        <span className="text-[12px] text-faint">One point per decision, oldest on the left</span>
      </figcaption>

      <div className="mb-1 flex items-baseline justify-between">
        <p className="text-[12px] text-muted">Questions it has been checked against</p>
        <p className="num text-[11px] text-faint">0 to {Math.round(maxSuite)}</p>
      </div>
      <div className="mb-4 flex items-baseline justify-between">
        <p className="text-[12px] text-muted">Score on questions it never saw</p>
        <p className="num text-[11px] text-faint">0.00 to 1.00</p>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label="Two charts sharing one time axis. Top: the number of questions the system has been checked against, rising. Bottom: its score on questions it never saw."
      >
        <line x1={padL} y1={topY + panelH} x2={padL + innerW} y2={topY + panelH} stroke="#262a33" strokeWidth="1" />
        <line x1={padL} y1={bottomY + panelH} x2={padL + innerW} y2={bottomY + panelH} stroke="#262a33" strokeWidth="1" />
        <line
          x1={padL}
          y1={bottomY}
          x2={padL + innerW}
          y2={bottomY}
          stroke="#262a33"
          strokeWidth="1"
          strokeDasharray="3 4"
        />

        <text x={padL - 8} y={topY + 8} textAnchor="end" fontSize="10" fill="#757c89">
          {Math.round(maxSuite)}
        </text>
        <text x={padL - 8} y={topY + panelH} textAnchor="end" fontSize="10" fill="#757c89">
          0
        </text>
        <text x={padL - 8} y={bottomY + 8} textAnchor="end" fontSize="10" fill="#757c89">
          1.00
        </text>
        <text x={padL - 8} y={bottomY + panelH} textAnchor="end" fontSize="10" fill="#757c89">
          0.00
        </text>

        {ordered.length > 1 ? <polygon fill="#d9a15b" fillOpacity="0.08" points={suiteArea} /> : null}
        {ordered.length > 1 ? (
          <polyline fill="none" stroke="#d9a15b" strokeWidth="2" strokeLinejoin="round" points={suitePoints} />
        ) : null}
        {ordered.map((d, i) => (
          <circle key={`s-${d.decision_id}`} cx={xFor(i)} cy={ySuite(d.suite_size)} r="3" fill="#d9a15b" />
        ))}

        {holdSegments.map((seg, idx) => (
          <polyline
            key={`h-${idx}`}
            fill="none"
            stroke="#6fbf8b"
            strokeWidth="2"
            strokeLinejoin="round"
            points={seg}
          />
        ))}
        {holdRows.map((r) => (
          <circle
            key={`hp-${ordered[r.i].decision_id}`}
            cx={xFor(r.i)}
            cy={yHold(r.v)}
            r="3"
            fill="#6fbf8b"
          />
        ))}
        {ordered.map((d, i) =>
          d.holdout_mrr === null ? (
            <circle key={`hm-${d.decision_id}`} cx={xFor(i)} cy={bottomY + panelH / 2} r="2.5" fill="none" stroke="#3a404c" strokeWidth="1.2" />
          ) : null
        )}

        {ordered.map((d, i) => (
          <text key={`x-${d.decision_id}`} x={xFor(i)} y={height - 6} textAnchor="middle" fontSize="10" fill="#757c89">
            {`#${i + 1}`} <tspan fill="#4a505c">{formatDate(d.created_at)}</tspan>
          </text>
        ))}
      </svg>

      <p className="mt-3 text-[12px] italic text-faint">
        A widening gap, where the top line keeps rising while the bottom one falls, is the overfitting alarm.
      </p>
    </figure>
  );
}
