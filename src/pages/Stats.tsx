import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Donut } from '../components/Donut';
import { MonthPicker } from '../components/MonthPicker';
import { db } from '../db';
import { formatAmount } from '../lib/money';
import { addMonths, monthKey, nextMonthStart, startOfMonth } from '../lib/time';

export function Stats() {
  const [month, setMonth] = useState(() => startOfMonth(Date.now()));

  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? [];

  const txs = useLiveQuery(async () => {
    return db.tx.where('time').between(month, nextMonthStart(month), true, false).toArray();
  }, [month]) ?? [];

  const sixMonthData = useLiveQuery(async () => {
    const start = addMonths(month, -5);
    const rows = await db.tx
      .where('time')
      .between(start, nextMonthStart(month), true, false)
      .toArray();
    const buckets = new Map<string, number>();
    for (let i = 0; i < 6; i++) {
      buckets.set(monthKey(addMonths(start, i)), 0);
    }
    for (const tx of rows) {
      if (tx.type !== 'expense') continue;
      const key = monthKey(tx.time);
      if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + tx.amount);
    }
    return {
      buckets: Array.from(buckets.entries()).map(([key, value]) => ({ key, value })),
      rows,
    };
  }, [month]);

  const sixMonths = sixMonthData?.buckets ?? [];

  const recurring = useMemo(() => {
    const rows = sixMonthData?.rows ?? [];
    const groups = new Map<
      string,
      { merchant: string; amount: number; months: Set<string>; last: number }
    >();
    for (const tx of rows) {
      if (tx.type !== 'expense') continue;
      const key = `${tx.merchant}|${tx.amount.toFixed(2)}`;
      const group =
        groups.get(key) ?? { merchant: tx.merchant, amount: tx.amount, months: new Set<string>(), last: 0 };
      group.months.add(monthKey(tx.time));
      group.last = Math.max(group.last, tx.time);
      groups.set(key, group);
    }
    return Array.from(groups.values())
      .filter((group) => group.months.size >= 3)
      .sort((a, b) => b.months.size - a.months.size || b.amount - a.amount)
      .slice(0, 5);
  }, [sixMonthData]);

  const categoryStats = useMemo(() => {
    const catMap = new Map(categories.map((c) => [c.id, c]));
    const totals = new Map<string, number>();
    let expense = 0;
    let income = 0;
    for (const tx of txs) {
      if (tx.type === 'expense') {
        expense += tx.amount;
        totals.set(tx.categoryId, (totals.get(tx.categoryId) ?? 0) + tx.amount);
      } else if (tx.type === 'income') {
        income += tx.amount;
      }
    }
    const data = Array.from(totals.entries())
      .map(([id, value]) => ({
        label: catMap.get(id)?.name ?? '其他',
        value,
        color: catMap.get(id)?.color ?? '#adb5bd',
        emoji: catMap.get(id)?.emoji ?? '🧾',
      }))
      .sort((a, b) => b.value - a.value);
    return { data, expense, income, count: txs.length };
  }, [txs, categories]);

  const topMerchants = useMemo(() => {
    const totals = new Map<string, number>();
    for (const tx of txs) {
      if (tx.type !== 'expense') continue;
      totals.set(tx.merchant, (totals.get(tx.merchant) ?? 0) + tx.amount);
    }
    return Array.from(totals.entries())
      .map(([merchant, value]) => ({ merchant, value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
  }, [txs]);

  const maxBar = Math.max(...sixMonths.map((b) => b.value), 1);
  const maxMerchant = Math.max(...topMerchants.map((m) => m.value), 1);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>统计</h1>
          <p className="page-sub">看清钱花在了哪里</p>
        </div>
        <MonthPicker month={month} onChange={setMonth} />
      </header>

      <div className="stat-cards">
        <div className="stat-card">
          <span>支出</span>
          <strong>¥{formatAmount(categoryStats.expense)}</strong>
        </div>
        <div className="stat-card">
          <span>收入</span>
          <strong className="income">¥{formatAmount(categoryStats.income)}</strong>
        </div>
        <div className="stat-card">
          <span>记录</span>
          <strong>{categoryStats.count} 笔</strong>
        </div>
      </div>

      <section className="card">
        <h2 className="card-title">分类占比</h2>
        {categoryStats.data.length === 0 ? (
          <p className="hint-text center">本月暂无支出记录</p>
        ) : (
          <div className="donut-layout">
            <Donut
              data={categoryStats.data}
              centerLabel="支出"
              centerValue={`¥${formatAmount(categoryStats.expense)}`}
            />
            <div className="legend">
              {categoryStats.data.map((item) => (
                <div className="legend-row" key={item.label}>
                  <span className="legend-dot" style={{ background: item.color }} />
                  <span className="legend-name">
                    {item.emoji} {item.label}
                  </span>
                  <span className="legend-percent">
                    {categoryStats.expense > 0
                      ? `${Math.round((item.value / categoryStats.expense) * 100)}%`
                      : '0%'}
                  </span>
                  <span className="legend-value">¥{formatAmount(item.value)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">近 6 个月支出</h2>
        <div className="bars">
          {sixMonths.map((bucket) => {
            const label = `${Number(bucket.key.slice(5))}月`;
            const height = bucket.value > 0 ? Math.max((bucket.value / maxBar) * 100, 6) : 0;
            return (
              <div className="bar-col" key={bucket.key}>
                <div className="bar-track">
                  <div className="bar-fill" style={{ height: `${height}%` }} />
                </div>
                <span className="bar-value">{bucket.value > 0 ? formatAmount(bucket.value) : ''}</span>
                <span className="bar-label">{label}</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">疑似订阅</h2>
        {recurring.length === 0 ? (
          <p className="hint-text center">近 6 个月没有识别到按月重复的支出</p>
        ) : (
          <div className="manage-list">
            {recurring.map((item) => (
              <div className="manage-row" key={`${item.merchant}-${item.amount}`}>
                <span className="manage-emoji" style={{ background: '#eef2ff' }}>
                  🔁
                </span>
                <span className="manage-name">{item.merchant}</span>
                <span className="badge soft">{item.months.size} 个月</span>
                <strong className="recurring-amount">¥{formatAmount(item.amount)}</strong>
              </div>
            ))}
          </div>
        )}
        <p className="hint-text">同商户、同金额在近 6 个月出现 3 次以上时标记为疑似订阅。</p>
      </section>

      <section className="card">
        <h2 className="card-title">支出最多的商户</h2>
        {topMerchants.length === 0 ? (
          <p className="hint-text center">本月暂无支出记录</p>
        ) : (
          <div className="merchant-list">
            {topMerchants.map((item, index) => (
              <div className="merchant-row" key={item.merchant}>
                <span className="merchant-rank">{index + 1}</span>
                <div className="merchant-main">
                  <div className="merchant-head">
                    <span>{item.merchant}</span>
                    <strong>¥{formatAmount(item.value)}</strong>
                  </div>
                  <div className="merchant-track">
                    <div className="merchant-fill" style={{ width: `${(item.value / maxMerchant) * 100}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
