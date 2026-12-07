import { addMonths, monthLabel, startOfMonth } from '../lib/time';

export function MonthPicker({ month, onChange }: { month: number; onChange: (m: number) => void }) {
  const currentMonth = startOfMonth(Date.now());
  return (
    <div className="month-picker">
      <button type="button" className="icon-btn" aria-label="上个月" onClick={() => onChange(addMonths(month, -1))}>
        ‹
      </button>
      <strong>{monthLabel(month)}</strong>
      <button
        type="button"
        className="icon-btn"
        aria-label="下个月"
        disabled={month >= currentMonth}
        onClick={() => onChange(addMonths(month, 1))}
      >
        ›
      </button>
    </div>
  );
}
