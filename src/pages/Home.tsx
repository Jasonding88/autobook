import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { db } from '../db';
import { formatAmount } from '../lib/money';
import { monthKey, nextMonthStart, startOfMonth } from '../lib/time';
import type { Tab } from '../types';
import { MonthPicker } from '../components/MonthPicker';
import { TxList } from '../components/TxList';

export function Home({ onNavigate }: { onNavigate: (tab: Tab) => void }) {
  const [month, setMonth] = useState(() => startOfMonth(Date.now()));
  const [keyword, setKeyword] = useState('');

  const txs = useLiveQuery(async () => {
    const rows = await db.tx
      .where('time')
      .between(month, nextMonthStart(month), true, false)
      .toArray();
    return rows.sort((a, b) => b.time - a.time);
  }, [month]) ?? [];

  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? [];

  const budget = useLiveQuery(
    () => db.budgets.where('month').equals(monthKey(month)).first(),
    [month]
  );

  const backupInfo = useLiveQuery(async () => {
    const [row, count] = await Promise.all([db.meta.get('lastBackupAt'), db.tx.count()]);
    return { last: typeof row?.value === 'number' ? row.value : null, count };
  }, []);
  const backupStale =
    backupInfo != null &&
    backupInfo.count >= 10 &&
    (!backupInfo.last || Date.now() - backupInfo.last > 14 * 86400000);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return txs;
    return txs.filter(
      (tx) => tx.merchant.toLowerCase().includes(kw) || (tx.note ?? '').toLowerCase().includes(kw)
    );
  }, [txs, keyword]);

  const summary = useMemo(() => {
    let expense = 0;
    let income = 0;
    for (const tx of txs) {
      if (tx.type === 'expense') expense += tx.amount;
      else if (tx.type === 'income') income += tx.amount;
    }
    return { expense, income, balance: income - expense };
  }, [txs]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>概览</h1>
          <p className="page-sub">每一笔，都算数</p>
        </div>
        <MonthPicker month={month} onChange={setMonth} />
      </header>

      <section className="hero">
        <div className="hero-label">本月支出</div>
        <div className="hero-amount">
          <span className="hero-currency">¥</span>
          {formatAmount(summary.expense)}
        </div>
        <div className="hero-meta">
          <span>收入 ¥{formatAmount(summary.income)}</span>
          <span className="hero-dot">·</span>
          <span>结余 {summary.balance < 0 ? '-' : ''}¥{formatAmount(Math.abs(summary.balance))}</span>
        </div>
        <div className="hero-orbit hero-orbit-a" aria-hidden />
        <div className="hero-orbit hero-orbit-b" aria-hidden />
      </section>

      {backupInfo && backupStale && (
        <button type="button" className="backup-tip" onClick={() => onNavigate('settings')}>
          <span>已有 {backupInfo.count} 笔记录，建议导出备份</span>
          <span>去备份 →</span>
        </button>
      )}

      {budget && budget.amount > 0 && (
        <div className={`budget-card ${summary.expense > budget.amount ? 'over' : ''}`}>
          <div className="budget-head">
            <span>本月预算</span>
            <span>
              ¥{formatAmount(summary.expense)} / ¥{formatAmount(budget.amount)}
            </span>
          </div>
          <div className="budget-track">
            <div
              className="budget-fill"
              style={{ width: `${Math.min((summary.expense / budget.amount) * 100, 100)}%` }}
            />
          </div>
          <div className="budget-foot">
            {summary.expense > budget.amount
              ? `已超支 ¥${formatAmount(summary.expense - budget.amount)}`
              : `剩余 ¥${formatAmount(budget.amount - summary.expense)}`}
          </div>
        </div>
      )}

      {txs.length > 0 && (
        <div className="search-bar">
          <span aria-hidden>🔍</span>
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索商户或备注"
            aria-label="搜索流水"
          />
          {keyword && (
            <button type="button" className="clear-btn" aria-label="清空搜索" onClick={() => setKeyword('')}>
              ×
            </button>
          )}
        </div>
      )}

      {txs.length === 0 ? (
        <div className="empty-wrap">
          <div className="empty-card">
            <div className="empty-emoji">🍃</div>
            <p className="empty-title">这个月还没有记录</p>
            <p className="empty-sub">导入账单可以一次补齐历史消费</p>
            <div className="empty-actions">
              <button type="button" className="btn primary" onClick={() => onNavigate('add')}>
                记一笔
              </button>
              <button type="button" className="btn ghost" onClick={() => onNavigate('import')}>
                导入账单
              </button>
            </div>
          </div>
        </div>
      ) : filtered.length > 0 ? (
        <TxList key={month} txs={filtered} categories={categories} />
      ) : (
        <p className="hint-text">没有匹配「{keyword}」的记录</p>
      )}
    </div>
  );
}
