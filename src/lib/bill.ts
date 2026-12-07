import Papa from 'papaparse';
import { db } from '../db';
import type { ParsedRow, ParsedTx, TxType } from '../types';
import { classifySync } from './classify';
import { txHash } from './hash';
import { parseAmount } from './money';
import { parseBillTime } from './time';

export interface BillParseResult {
  format: '支付宝' | '微信支付' | '通用';
  rows: ParsedRow[];
  skipped: Array<{ reason: string; raw: string }>;
}

export type BillFileContent =
  | { kind: 'text'; text: string }
  | { kind: 'table'; table: string[][]; cue: string };

function decodeBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('gbk').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

function decodeBuffer(buf: ArrayBuffer): string {
  return decodeBytes(new Uint8Array(buf));
}

const pad2 = (n: number) => String(n).padStart(2, '0');

function cellToText(value: unknown): string {
  if (value == null) return '';
  if (value instanceof Date) {
    return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())} ${pad2(value.getHours())}:${pad2(value.getMinutes())}:${pad2(value.getSeconds())}`;
  }
  return String(value);
}

/** 读取账单文件：CSV/TXT 走文本解码，XLSX/压缩包解析为二维表或内嵌 CSV */
export async function readBillFile(file: File): Promise<BillFileContent> {
  const name = file.name.toLowerCase();

  if (name.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser');
    const rows = await readSheet(file);
    const table = rows.map((row) => row.map(cellToText));
    return { kind: 'table', table, cue: 'Excel 账单' };
  }

  if (name.endsWith('.zip')) {
    const JSZip = (await import('jszip')).default;
    let zip: Awaited<ReturnType<typeof JSZip.loadAsync>>;
    try {
      zip = await JSZip.loadAsync(await file.arrayBuffer());
    } catch {
      throw new Error('压缩包无法打开，可能已加密。请在电脑解压后导入 CSV 文件。');
    }
    const entries = Object.values(zip.files).filter(
      (entry) => !entry.dir && /\.(csv|txt)$/i.test(entry.name) && !entry.name.includes('__MACOSX')
    );
    if (entries.length === 0) throw new Error('压缩包中没有 CSV / TXT 账单文件');

    let lastError: unknown = null;
    for (const entry of entries) {
      try {
        return { kind: 'text', text: decodeBytes(await entry.async('uint8array')) };
      } catch (e) {
        lastError = e;
      }
    }
    throw new Error(
      `压缩包读取失败${lastError instanceof Error ? `：${lastError.message}` : ''}。若为微信加密账单，请解压后导入 CSV。`
    );
  }

  return { kind: 'text', text: decodeBuffer(await file.arrayBuffer()) };
}

const cell = (row: string[], index: number): string => (index >= 0 ? String(row[index] ?? '').trim() : '');

/** 从 CSV 文本解析账单 */
export function parseBillText(text: string): BillParseResult {
  const lines = text.split(/\r?\n/);
  const headerIdx = lines.findIndex(
    (line) => line.includes('交易时间') && (line.includes('金额') || line.includes('收/支'))
  );
  if (headerIdx < 0) {
    throw new Error('未识别到账单表头，请确认是支付宝/微信导出的账单文件');
  }
  const cue = lines.slice(0, headerIdx).join('\n');
  const parsed = Papa.parse<string[]>(lines.slice(headerIdx).join('\n'), {
    skipEmptyLines: 'greedy',
  });
  const table = parsed.data.map((row) => row.map((value) => String(value ?? '')));
  return parseBillTable(table, cue);
}

/** 从二维表解析账单（CSV 与 Excel 共用） */
export function parseBillTable(table: string[][], cue = ''): BillParseResult {
  const headerIdx = table.findIndex((row) => {
    const joined = row.join(',');
    return joined.includes('交易时间') && (joined.includes('金额') || joined.includes('收/支'));
  });
  if (headerIdx < 0) {
    throw new Error('未识别到账单表头，请确认是支付宝/微信导出的账单文件');
  }

  const header = table[headerIdx].map((h) => String(h ?? '').replace(/^\uFEFF/, '').trim());
  const findCol = (...names: string[]) =>
    header.findIndex((h) => names.some((name) => h.includes(name)) && !h.includes('方式'));

  const format: BillParseResult['format'] =
    /微信支付|微信昵称/.test(cue) || header.some((h) => h.includes('当前状态'))
      ? '微信支付'
      : /支付宝/.test(cue) || header.some((h) => h.includes('交易分类'))
        ? '支付宝'
        : '通用';

  const idx = {
    time: findCol('交易时间'),
    direction: findCol('收/支') >= 0 ? findCol('收/支') : findCol('收支'),
    amount: header.findIndex((h) => h.includes('金额')),
    merchant: findCol('交易对方'),
    note: findCol('商品说明') >= 0 ? findCol('商品说明') : findCol('商品'),
    hint: findCol('交易分类') >= 0 ? findCol('交易分类') : findCol('交易类型'),
    status: findCol('交易状态') >= 0 ? findCol('交易状态') : findCol('当前状态'),
    remark: findCol('备注'),
  };

  if (idx.time < 0 || idx.amount < 0) {
    throw new Error('账单缺少「交易时间」或「金额」列，暂不支持该格式');
  }

  const rows: ParsedRow[] = [];
  const skipped: BillParseResult['skipped'] = [];

  for (const raw of table.slice(headerIdx + 1)) {
    if (!Array.isArray(raw) || raw.every((value) => String(value ?? '').trim() === '')) continue;

    const time = parseBillTime(cell(raw, idx.time));
    const amount = parseAmount(cell(raw, idx.amount));
    const status = cell(raw, idx.status);
    const direction = cell(raw, idx.direction);
    const line = raw.join(',');

    if (time == null || amount == null) {
      continue; // 说明、页脚等噪声行
    }
    if (/失败|已关闭|交易关闭|撤销|全额退款/.test(status)) {
      skipped.push({ reason: status || '交易未成功', raw: line });
      continue;
    }

    let type: TxType = 'expense';
    if (direction.includes('收入')) type = 'income';
    else if (direction.includes('支出')) type = 'expense';
    else type = 'transfer';

    const merchant = cell(raw, idx.merchant) || '未知商户';
    const note = [cell(raw, idx.note), cell(raw, idx.remark)].filter(Boolean).join(' · ');

    rows.push({
      time,
      type,
      amount,
      merchant,
      note: note || undefined,
      hint: cell(raw, idx.hint) || undefined,
      raw: line,
    });
  }

  return { format, rows, skipped };
}

/** 规则分类 + 去重检测，得到可确认导入的记录 */
export async function prepareImport(rows: ParsedRow[]): Promise<ParsedTx[]> {
  const [rules, existing] = await Promise.all([db.rules.toArray(), db.tx.toArray()]);
  const existingHashes = new Set(existing.map((tx) => tx.hash));
  const seen = new Set<string>();

  return rows.map((row) => {
    const c = classifySync(
      { merchant: row.merchant, note: row.note, hint: row.hint, type: row.type },
      rules
    );
    const hash = txHash(['bill', row.time, row.amount.toFixed(2), row.merchant]);
    const duplicate = existingHashes.has(hash) || seen.has(hash);
    seen.add(hash);
    return {
      ...row,
      hash,
      categoryId: c.categoryId,
      confidence: c.confidence,
      reason: c.reason,
      duplicate,
    };
  });
}
