import { parseAmount, toHalfWidth } from './money';
import { parseLooseTime } from './time';

export interface ReceiptInfo {
  amount: number | null;
  merchant: string;
  time: number | null;
  text: string;
}

/**
 * 浏览器端 OCR：Tesseract.js 懒加载，中文模型首次使用时从 CDN 下载。
 * 也可直接把 OCR 结果粘贴到输入框，走同一套文本解析。
 */
export async function recognizeImage(
  file: File,
  onProgress?: (progress: number, status: string) => void
): Promise<string> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('chi_sim', 1, {
    logger: (m: { status: string; progress: number }) => {
      onProgress?.(m.progress ?? 0, m.status);
    },
  });
  try {
    const { data } = await worker.recognize(file);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

function numbersIn(line: string): number[] {
  const matches = line.match(/\d+(?:[.,]\d{1,2})?/g) ?? [];
  return matches
    .map((m) => parseAmount(m))
    .filter((n): n is number => n != null && n > 0 && n < 1000000);
}

function extractMerchant(lines: string[]): string {
  const labeled = lines.find((l) => /(商户|收款方|门店|商家)/.test(l));
  if (labeled) {
    const cleaned = labeled
      .replace(/(商户名称|商户全称|商户|收款方|门店|商家)[:：]?/, '')
      .replace(/[¥￥].*$/, '')
      .trim();
    if (cleaned.length >= 2) return cleaned.slice(0, 24);
  }
  const candidate = lines.find(
    (l) =>
      /[\u4e00-\u9fa5]{2,}/.test(l) &&
      !/合计|实付|实收|总计|支付|金额|订单|时间|日期|交易|收据|小票|发票|欢迎|电话|地址/.test(l) &&
      l.length <= 30
  );
  return candidate?.slice(0, 24) ?? 'OCR 识别';
}

/** 从小票/支付截图的 OCR 文本中提取金额、商户、时间 */
export function parseReceiptText(text: string, now = Date.now()): ReceiptInfo {
  const source = toHalfWidth(text).replace(/\r/g, '');
  const lines = source
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  let amount: number | null = null;
  const totalLine = lines.find((l) => /(合计|实付|实收|总计|总金额|应付|支付金额)/.test(l));
  if (totalLine) {
    const nums = numbersIn(totalLine);
    if (nums.length > 0) amount = Math.max(...nums);
  }
  if (amount == null) {
    const marked = lines.filter((l) => /[¥￥]|元/.test(l)).flatMap(numbersIn);
    if (marked.length > 0) amount = Math.max(...marked);
  }
  if (amount == null) {
    const all = numbersIn(source);
    if (all.length > 0) amount = Math.max(...all);
  }

  const merchant = extractMerchant(lines);
  const time = parseLooseTime(source, now);

  return { amount, merchant, time, text: source };
}
