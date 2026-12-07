import { db } from '../db';
import type { Category, Tx } from '../types';
import { formatAmount } from './money';
import { formatDate, formatDateTime } from './time';

function download(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportJson(): Promise<number> {
  const [tx, categories, rules, accounts] = await Promise.all([
    db.tx.toArray(),
    db.categories.toArray(),
    db.rules.toArray(),
    db.accounts.toArray(),
  ]);
  const payload = {
    app: 'autobook',
    version: 1,
    exportedAt: new Date().toISOString(),
    tx,
    categories,
    rules,
    accounts,
  };
  download(
    `autobook-backup-${formatDate(Date.now())}.json`,
    JSON.stringify(payload, null, 2),
    'application/json'
  );
  await db.meta.put({ key: 'lastBackupAt', value: Date.now() });
  return tx.length;
}

export async function importJson(file: File): Promise<number> {
  const text = await file.text();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('文件不是有效的 JSON');
  }
  const payload = data as {
    tx?: unknown;
    categories?: unknown;
    rules?: unknown;
    accounts?: unknown;
  };
  if (!Array.isArray(payload.tx)) throw new Error('备份文件缺少交易记录');

  const categories = (Array.isArray(payload.categories) ? payload.categories : []) as Category[];
  const rules = (Array.isArray(payload.rules) ? payload.rules : []) as Array<{
    merchant: string;
    categoryId: string;
    hits?: number;
  }>;
  const accounts = (Array.isArray(payload.accounts) ? payload.accounts : []) as Array<{
    id: string;
    name: string;
  }>;
  const txs = payload.tx as Tx[];

  let imported = 0;
  await db.transaction('rw', db.tx, db.categories, db.rules, db.accounts, async () => {
    if (categories.length > 0) await db.categories.bulkPut(categories);
    if (accounts.length > 0) await db.accounts.bulkPut(accounts);

    for (const rule of rules) {
      if (!rule?.merchant || !rule?.categoryId) continue;
      const existing = await db.rules.where('merchant').equals(rule.merchant).first();
      if (!existing) {
        await db.rules.add({
          merchant: rule.merchant,
          categoryId: rule.categoryId,
          hits: rule.hits ?? 1,
          updatedAt: Date.now(),
        });
      }
    }

    for (const tx of txs) {
      if (!tx || typeof tx !== 'object' || !tx.hash || !tx.time || !tx.amount) continue;
      const exists = await db.tx.where('hash').equals(tx.hash).count();
      if (exists > 0) continue;
      await db.tx.add({
        hash: tx.hash,
        time: tx.time,
        type: tx.type ?? 'expense',
        amount: tx.amount,
        categoryId: tx.categoryId || 'other',
        merchant: tx.merchant || '未知商户',
        note: tx.note,
        source: tx.source ?? 'manual',
        account: tx.account,
        raw: tx.raw,
        createdAt: tx.createdAt ?? Date.now(),
      });
      imported++;
    }
  });
  return imported;
}

export async function exportCsv(): Promise<number> {
  const [txs, categories] = await Promise.all([db.tx.orderBy('time').reverse().toArray(), db.categories.toArray()]);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const typeName = { expense: '支出', income: '收入', transfer: '转账' } as const;
  const sourceName = { manual: '手动', bill: '账单导入', sms: '短信', ocr: 'OCR' } as const;

  const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['时间', '类型', '金额', '分类', '商户', '备注', '来源', '账户'].map(esc).join(',');
  const lines = txs.map((tx) =>
    [
      formatDateTime(tx.time),
      typeName[tx.type] ?? tx.type,
      formatAmount(tx.amount),
      catName.get(tx.categoryId) ?? tx.categoryId,
      tx.merchant,
      tx.note ?? '',
      sourceName[tx.source] ?? tx.source,
      tx.account ?? '',
    ]
      .map(esc)
      .join(',')
  );
  download(`autobook-${formatDate(Date.now())}.csv`, '\uFEFF' + [header, ...lines].join('\r\n'), 'text/csv;charset=utf-8');
  await db.meta.put({ key: 'lastBackupAt', value: Date.now() });
  return txs.length;
}

export async function clearAll(): Promise<void> {
  await db.transaction('rw', db.tx, db.rules, async () => {
    await db.tx.clear();
    await db.rules.clear();
  });
}
