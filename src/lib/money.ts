/** 全角字符转半角，便于金额/日期解析 */
export function toHalfWidth(input: string): string {
  return input
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ');
}

/** 解析金额：¥1,234.50 / 38.5元 / 人民币 100 */
export function parseAmount(input: string | number): number | null {
  if (typeof input === 'number') return Number.isFinite(input) ? round2(Math.abs(input)) : null;
  const text = toHalfWidth(String(input ?? ''))
    .replace(/(人民币|RMB|CNY)/gi, '')
    .replace(/[¥￥,，\s元]/g, '');
  const m = text.match(/-?\d+(?:\.\d{1,2})?/);
  if (!m) return null;
  const n = Number(m[0]);
  if (!Number.isFinite(n) || n === 0) return null;
  return round2(Math.abs(n));
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatAmount(n: number): string {
  const sign = n < 0 ? '-' : '';
  const fixed = Math.abs(n).toFixed(2);
  const [int, dec] = fixed.split('.');
  return `${sign}${int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${dec}`;
}

export function yuan(n: number): string {
  return `¥${formatAmount(n)}`;
}

export function signedYuan(n: number, type: 'expense' | 'income' | 'transfer'): string {
  if (type === 'income') return `+${formatAmount(n)}`;
  if (type === 'transfer') return `→${formatAmount(n)}`;
  return `-${formatAmount(n)}`;
}
