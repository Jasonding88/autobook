export interface DonutDatum {
  label: string;
  value: number;
  color: string;
}

export function Donut({
  data,
  centerLabel,
  centerValue,
}: {
  data: DonutDatum[];
  centerLabel: string;
  centerValue: string;
}) {
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const R = 62;
  const C = 2 * Math.PI * R;
  let offset = 0;

  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 200 200" className="donut" role="img" aria-label={`${centerLabel} ${centerValue}`}>
        <circle cx="100" cy="100" r={R} fill="none" stroke="#eef1f4" strokeWidth="22" />
        {total > 0 &&
          data.map((d) => {
            const fraction = d.value / total;
            const length = fraction * C;
            const segment = (
              <circle
                key={d.label}
                cx="100"
                cy="100"
                r={R}
                fill="none"
                stroke={d.color}
                strokeWidth="22"
                strokeLinecap="round"
                strokeDasharray={`${Math.max(length - 3, 0.5)} ${C}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 100 100)"
              />
            );
            offset += length;
            return segment;
          })}
      </svg>
      <div className="donut-center">
        <span>{centerLabel}</span>
        <strong>{centerValue}</strong>
      </div>
    </div>
  );
}
