import Dexie, { type Table } from 'dexie';
import type { Account, AiSettings, Budget, Category, MerchantRule, Tx } from './types';
import { BUILTIN_ACCOUNTS, BUILTIN_CATEGORIES, DEFAULT_AI } from './seed';

interface MetaRow {
  key: string;
  value: unknown;
}

class AutoBookDB extends Dexie {
  tx!: Table<Tx, number>;
  categories!: Table<Category, string>;
  rules!: Table<MerchantRule, number>;
  accounts!: Table<Account, string>;
  budgets!: Table<Budget, number>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super('autobook');
    this.version(1).stores({
      tx: '++id, &hash, time, categoryId, type, merchant, source',
      categories: 'id, kind',
      rules: '++id, &merchant, categoryId, updatedAt',
      accounts: 'id',
      meta: 'key',
    });
    this.version(2).stores({
      budgets: '++id, &month',
    });
  }
}

export const db = new AutoBookDB();

/** 首次启动写入内置分类与账户；已存在则补齐内置分类（不覆盖用户改动） */
export async function ensureSeed(): Promise<void> {
  await db.transaction('rw', db.categories, db.accounts, db.meta, async () => {
    for (const cat of BUILTIN_CATEGORIES) {
      const exists = await db.categories.get(cat.id);
      if (!exists) await db.categories.put(cat);
    }
    for (const acc of BUILTIN_ACCOUNTS) {
      const exists = await db.accounts.get(acc.id);
      if (!exists) await db.accounts.put(acc);
      else if (exists.builtin === undefined) await db.accounts.update(acc.id, { builtin: true });
    }
    await db.meta.put({ key: 'seeded', value: true });
  });
}

/** 用户修正分类后，记住这个商户，下次自动命中 */
export async function learnMerchant(merchant: string, categoryId: string): Promise<void> {
  const key = merchant.trim();
  if (!key || key === '未知商户') return;
  const existing = await db.rules.where('merchant').equals(key).first();
  if (existing) {
    await db.rules.update(existing.id!, {
      categoryId,
      hits: existing.hits + 1,
      updatedAt: Date.now(),
    });
  } else {
    await db.rules.add({ merchant: key, categoryId, hits: 1, updatedAt: Date.now() });
  }
}

export async function updateTxCategory(tx: Tx, categoryId: string): Promise<void> {
  if (tx.id == null) return;
  await db.tx.update(tx.id, { categoryId });
  await learnMerchant(tx.merchant, categoryId);
}

export async function getAiSettings(): Promise<AiSettings> {
  const row = await db.meta.get('ai');
  return { ...DEFAULT_AI, ...(row?.value as Partial<AiSettings> | undefined) };
}

export async function saveAiSettings(settings: AiSettings): Promise<void> {
  await db.meta.put({ key: 'ai', value: settings });
}

/** 保存分类（新建或编辑），内置分类同样允许改名/换图标/换颜色 */
export async function saveCategory(category: Category): Promise<void> {
  await db.categories.put(category);
}

/** 删除自定义分类：相关流水迁移到默认分类，并清理指向它的商户记忆 */
export async function deleteCategory(categoryId: string): Promise<void> {
  const category = await db.categories.get(categoryId);
  if (!category) return;
  if (category.builtin) throw new Error('内置分类不能删除');
  const fallback = category.kind === 'income' ? 'other_income' : 'other';
  await db.transaction('rw', db.categories, db.tx, db.rules, async () => {
    await db.tx.where('categoryId').equals(categoryId).modify({ categoryId: fallback });
    await db.rules.where('categoryId').equals(categoryId).delete();
    await db.categories.delete(categoryId);
  });
}

export async function saveAccount(account: Account): Promise<void> {
  await db.accounts.put(account);
}

/** 删除自定义账户：相关流水的账户字段置空 */
export async function deleteAccount(accountId: string): Promise<void> {
  const account = await db.accounts.get(accountId);
  if (!account) return;
  if (account.builtin) throw new Error('内置账户不能删除');
  await db.transaction('rw', db.accounts, db.tx, async () => {
    await db.tx
      .filter((tx) => tx.account === accountId)
      .modify((tx) => {
        delete tx.account;
      });
    await db.accounts.delete(accountId);
  });
}

export async function getMonthlyBudget(month: string): Promise<Budget | undefined> {
  return db.budgets.where('month').equals(month).first();
}

export async function setMonthlyBudget(month: string, amount: number | null): Promise<void> {
  const existing = await db.budgets.where('month').equals(month).first();
  if (amount == null || amount <= 0) {
    if (existing?.id != null) await db.budgets.delete(existing.id);
    return;
  }
  if (existing?.id != null) {
    await db.budgets.update(existing.id, { amount, updatedAt: Date.now() });
  } else {
    await db.budgets.add({ month, amount, updatedAt: Date.now() });
  }
}
