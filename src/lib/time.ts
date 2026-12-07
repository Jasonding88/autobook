const pad = (n: number) => String(n).padStart(2, '0');

export function startOfMonth(input: number | Date): number {
  const d = new Date(input);
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

export function nextMonthStart(input: number | Date): number {
  const d = new Date(input);
  return new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();
}

export function addMonths(input: number | Date, n: number): number {
  const d = new Date(input);
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
}

export function monthKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function monthLabel(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}年${d.getMonth() + 1}月`;
}

export function formatDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateTime(ts: number): string {
  return `${formatDate(ts)} ${formatTime(ts)}`;
}

export function dayLabel(ts: number, now = Date.now()): string {
  const today = new Date(now);
  const target = new Date(ts);
  const dayStart = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const diff = Math.round((todayStart - dayStart) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${target.getMonth() + 1}月${target.getDate()}日 ${week[target.getDay()]}`;
}

export function toDateTimeLocal(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDateTimeLocal(v: string): number {
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? Date.now() : t;
}

/** 解析账单里的时间：2024-01-02 12:00:00 / 2024/1/2 12:00 */
export function parseBillTime(input: string): number | null {
  const text = String(input ?? '').trim();
  const m = text.match(/(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?(?:[ T]+(\d{1,2}):?(\d{1,2})?:?(\d{1,2})?)?/);
  if (!m) return null;
  const d = new Date(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]),
    Number(m[4] ?? 0),
    Number(m[5] ?? 0),
    Number(m[6] ?? 0)
  );
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

/** 从短信等自然文本中解析时间，缺年份时按当前年推断 */
export function parseLooseTime(text: string, now = Date.now()): number | null {
  const full = text.match(/(20\d{2})[-/年](\d{1,2})[-/月](\d{1,2})日?[^\d]{0,4}(\d{1,2})[：:时](\d{1,2})?/);
  if (full) {
    const d = new Date(Number(full[1]), Number(full[2]) - 1, Number(full[3]), Number(full[4] ?? 0), Number(full[5] ?? 0));
    if (!Number.isNaN(d.getTime())) return d.getTime();
  }
  const fullDate = text.match(/(20\d{2})[-/年](\d{1,2})[-/月](\d{1,2})/);
  if (fullDate) {
    const d = new Date(Number(fullDate[1]), Number(fullDate[2]) - 1, Number(fullDate[3]));
    if (!Number.isNaN(d.getTime())) return d.getTime();
  }
  const md = text.match(/(\d{1,2})月(\d{1,2})日?\s*(\d{1,2})?[：:时]?(\d{1,2})?/);
  if (md) {
    const nowDate = new Date(now);
    const d = new Date(nowDate.getFullYear(), Number(md[1]) - 1, Number(md[2]), Number(md[3] ?? nowDate.getHours()), Number(md[4] ?? nowDate.getMinutes()));
    // 跨年处理：解析出的日期明显晚于当前时间，视为上一年
    if (d.getTime() > now + 86400000 && Number(md[1]) >= 12 && nowDate.getMonth() <= 1) {
      d.setFullYear(d.getFullYear() - 1);
    }
    if (!Number.isNaN(d.getTime())) return d.getTime();
  }
  return null;
}
