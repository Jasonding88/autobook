import type { TxType } from '../types';
import { parseAmount, toHalfWidth } from './money';
import { parseLooseTime } from './time';

export interface SmsParsed {
  amount: number;
  type: TxType;
  merchant: string;
  time: number;
  note: string;
  confidence: number;
}

export type SmsParseResult =
  | { ok: true; data: SmsParsed }
  | { ok: false; error: string };

const BANK_NAMES = [
  '招商银行', '工商银行', '建设银行', '农业银行', '中国银行', '交通银行',
  '浦发银行', '中信银行', '民生银行', '平安银行', '兴业银行', '光大银行',
  '邮政储蓄', '广发银行', '华夏银行', '支付宝', '微信支付', '云闪付',
];

function pickAmount(text: string): number | null {
  const patterns = [
    /(?:人民币|RMB|CNY)\s*([\d,]+(?:\.\d{1,2})?)/i,
    /[¥￥]\s*([\d,]+(?:\.\d{1,2})?)/,
    /([\d,]+(?:\.\d{1,2})?)\s*元/,
    /(?:金额|消费|支出|收入|入账|存入|支付|扣款|转出)[^\d]{0,8}([\d,]+(?:\.\d{1,2})?)/,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const n = parseAmount(m[1]);
    if (n != null && n >= 0.01 && n < 10000000) return n;
  }
  return null;
}

function extractMerchant(text: string): string {
  const brackets = [...text.matchAll(/[【\[]([^】\]]{1,30})[】\]]/g)].map((m) => m[1].trim());
  const candidate = brackets.find(
    (b) => b.length >= 2 && !BANK_NAMES.some((bank) => b.includes(bank)) && !/银行|支付宝|微信|云闪付/.test(b)
  );
  if (candidate) return candidate;

  const at = text.match(/(?:在|于)\s*([^\s，,。；;]{2,20}?)(?:消费|支付|扣款|完成|商户)/);
  if (at) return at[1];

  const shop = text.match(/商户[：:]?\s*([^\s，,。；;]{2,20})/);
  if (shop) return shop[1];

  return '未知商户';
}

/** 从银行/支付通知短信中解析一笔交易 */
export function parseSms(input: string, now = Date.now()): SmsParseResult {
  const text = toHalfWidth(String(input ?? ''))
    .replace(/\[/g, '【')
    .replace(/\]/g, '】')
    .replace(/：/g, ':')
    .trim();

  if (!text) return { ok: false, error: '请粘贴短信或支付通知文本' };
  if (text.length < 6) return { ok: false, error: '文本太短，无法识别' };

  const amount = pickAmount(text);
  if (amount == null) return { ok: false, error: '未找到有效金额，请手动补充' };

  const incomeSignal = /(入账|收入|存入|转入|到账|退款|工资|报销|转入金额)/.test(text);
  const expenseSignal = /(支出|消费|付款|扣款|转出|取现|支付成功|交易金额)/.test(text);
  if (!incomeSignal && !expenseSignal) {
    return { ok: false, error: '无法判断收支方向（缺少“消费/入账”等关键词），请手动选择' };
  }
  const type: TxType = incomeSignal ? 'income' : 'expense';

  const merchant = extractMerchant(text);
  const time = parseLooseTime(text, now) ?? now;
  const bank = BANK_NAMES.find((b) => text.includes(b));

  return {
    ok: true,
    data: {
      amount,
      type,
      merchant,
      time,
      note: bank ? `短信导入 · ${bank}` : '短信导入',
      confidence: merchant === '未知商户' ? 0.55 : 0.85,
    },
  };
}
