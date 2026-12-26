import type { DecisionRecord } from "@/lib/types";

export function SuiteHoldoutChart({ decisions }: { decisions: DecisionRecord[] }) {
  const ordered = [...decisions].reverse();
  if (ordered.length === 0) {
    return (
      <section className="ui-card p-6">
        <h2 className="text-base font-semibold text-ink">Suite size against holdout MRR</h2>
        <p className="mt-2 text-sm text-muted">
          No decision points recorded yet. A growing gap between the two lines is the overfitting
          alarm.
        </p>
      </section>
    );
  }

  const width = 760;
  const height = 140;
  const padL = 44;
  const padR = 20;
  const padT = 14;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const maxSuite = Math.max(10, ...ordered.map((d) => d.suite_size)) * 1.15;
  const xFor = (i: number) =>
    ordered.length === 1 ? padL + innerW / 2 : padL + (i / (ordered.length - 1)) * innerW;
  const ySuite = (v: number) => padT + innerH - (v / maxSuite) * innerH;
  const yHold = (v: number) => padT + innerH - Math.min(1, Math.max(0, v)) * innerH;

  const suitePoints = ordered.map((d, i) => `${xFor(i)},${ySuite(d.suite_size)}`).join(" ");
  const suiteArea = `${xFor(0)},${padT + innerH} ${suitePoints} ${xFor(ordered.length - 1)},${padT + innerH}`;

  // Group contiguous holdout MRR points; show gaps as dashed bridges without fabricating zeros.
  const validHold = ordered
    .map((d, i) => ({ x: xFor(i), y: d.holdout_mrr !== null ? yHold(d.holdout_mrr) : null, v: d.holdout_mrr }))
    .filter((pt): pt is { x: number; y: number; v: number } => pt.y !== null && pt.v !== null);
  const holdPoints = validHold.map((pt) => `${pt.x},${pt.y}`).join(" ");
  const hasGaps = validHold.length < ordered.length;

  return (
    <section className="ui-card space-y-6 p-5 sm:p-6">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-ink">Suite size against holdout MRR</h2>
        <p className="text-xs text-muted">
          The two checks share the same horizontal step numbers from oldest to newest.
        </p>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
          Questions it has been checked against
        </p>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full"
          role="img"
          aria-label="Chart showing regression suite size across each loop decision"
        >
          <line x1={padL} y1={padT} x2={width - padR} y2={padT} stroke="var(--color-line)" strokeWidth="1" />
          <line x1={padL} y1={padT + innerH / 2} x2={width - padR} y2={padT + innerH / 2} stroke="var(--color-line)" strokeWidth="1" />
          <line x1={padL} y1={padT + innerH} x2={width - padR} y2={padT + innerH} stroke="var(--color-line)" strokeWidth="1" />

          <text x={padL - 10} y={padT + 4} textAnchor="end" fontSize="11" fill="var(--color-faint)">
            {Math.round(maxSuite)}
          </text>
          <text x={padL - 10} y={padT + innerH + 4} textAnchor="end" fontSize="11" fill="var(--color-faint)">
            0
          </text>

          {ordered.length > 1 ? (
            <>
              <polygon points={suiteArea} fill="var(--color-accent)" fillOpacity="0.08" />
              <polyline fill="none" stroke="var(--color-accent)" strokeWidth="2" points={suitePoints} />
            </>
          ) : null}

          {ordered.map((d, i) => (
            <circle
              key={`s-${d.decision_id}`}
              cx={xFor(i)}
              cy={ySuite(d.suite_size)}
              r="3.5"
              fill="var(--color-accent)"
            />
          ))}

          {ordered.map((d, i) => (
            <text
              key={`xs-${d.decision_id}`}
              x={xFor(i)}
              y={height - 6}
              textAnchor="middle"
              fontSize="11"
              fill="var(--color-faint)"
            >
              #{i + 1}
            </text>
          ))}
        </svg>
      </div>

      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
          Score on questions it never saw
        </p>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full"
          role="img"
          aria-label="Chart showing holdout MRR score across each loop decision"
        >
          <line x1={padL} y1={padT} x2={width - padR} y2={padT} stroke="var(--color-line)" strokeWidth="1" />
          <line x1={padL} y1={padT + innerH / 2} x2={width - padR} y2={padT + innerH / 2} stroke="var(--color-line)" strokeWidth="1" />
          <line x1={padL} y1={padT + innerH} x2={width - padR} y2={padT + innerH} stroke="var(--color-line)" strokeWidth="1" />

          <text x={padL - 10} y={padT + 4} textAnchor="end" fontSize="11" fill="var(--color-faint)">
            1.00
          </text>
          <text x={padL - 10} y={padT + innerH / 2 + 4} textAnchor="end" fontSize="11" fill="var(--color-faint)">
            0.50
          </text>
          <text x={padL - 10} y={padT + innerH + 4} textAnchor="end" fontSize="11" fill="var(--color-faint)">
            0.00
          </text>

          {validHold.length > 1 ? (
            <polyline
              fill="none"
              stroke="var(--color-good)"
              strokeWidth="2"
              strokeDasharray={hasGaps ? "5 4" : undefined}
              points={holdPoints}
            />
          ) : null}

          {validHold.map((pt, i) => (
            <circle key={`h-${i}`} cx={pt.x} cy={pt.y} r="3.5" fill="var(--color-good)" />
          ))}

          {ordered.map((d, i) => (
            <text
              key={`xh-${d.decision_id}`}
              x={xFor(i)}
              y={height - 6}
              textAnchor="middle"
              fontSize="11"
              fill="var(--color-faint)"
            >
              #{i + 1}
            </text>
          ))}
        </svg>
      </div>

      <p className="text-xs text-muted">
        If the top line climbs while the bottom line falls, that widening gap is the overfitting
        alarm.
      </p>
    </section>
  );
}
