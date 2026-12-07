import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { toast } from '../components/Toast';
import { db, learnMerchant } from '../db';
import { txHash } from '../lib/hash';
import { parseAmount } from '../lib/money';
import { fromDateTimeLocal, toDateTimeLocal } from '../lib/time';
import type { Account, Tx, TxType } from '../types';

const TYPE_OPTIONS: Array<{ value: TxType; label: string }> = [
  { value: 'expense', label: '支出' },
  { value: 'income', label: '收入' },
  { value: 'transfer', label: '转账' },
];

export function Add({ onSaved }: { onSaved: () => void }) {
  const [type, setType] = useState<TxType>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('food');
  const [merchant, setMerchant] = useState('');
  const [note, setNote] = useState('');
  const [time, setTime] = useState(() => Date.now());
  const [account, setAccount] = useState('alipay');
  const [saving, setSaving] = useState(false);

  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? [];
  const accounts = useLiveQuery(() => db.accounts.toArray(), []) ?? [];

  const pool = categories.filter((c) =>
    type === 'transfer' ? c.kind === 'transfer' : c.kind === type
  );

  function changeType(next: TxType) {
    setType(next);
    const nextPool = categories.filter((c) =>
      next === 'transfer' ? c.kind === 'transfer' : c.kind === next
    );
    if (!nextPool.some((c) => c.id === categoryId)) {
      setCategoryId(nextPool[0]?.id ?? (next === 'income' ? 'other_income' : next === 'transfer' ? 'transfer' : 'other'));
    }
  }

  async function save() {
    const value = parseAmount(amount);
    if (value == null) {
      toast('请输入有效金额');
      return;
    }
    const finalCategory = type === 'transfer' ? 'transfer' : categoryId;
    const finalMerchant = merchant.trim() || (type === 'transfer' ? '账户转账' : '未知商户');
    const tx: Tx = {
      hash: txHash(['manual', Date.now(), value.toFixed(2), finalMerchant, Math.random().toString(36).slice(2)]),
      time,
      type,
      amount: value,
      categoryId: finalCategory,
      merchant: finalMerchant,
      note: note.trim() || undefined,
      source: 'manual',
      account,
      createdAt: Date.now(),
    };
    setSaving(true);
    try {
      await db.tx.add(tx);
      if (finalMerchant !== '未知商户' && finalMerchant !== '账户转账' && type !== 'transfer') {
        await learnMerchant(finalMerchant, finalCategory);
      }
      toast('已记一笔');
      onSaved();
    } catch (e) {
      toast(`保存失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>记一笔</h1>
          <p className="page-sub">选好分类后，下次同商户会自动识别</p>
        </div>
      </header>

      <div className="segmented">
        {TYPE_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={`segment ${type === opt.value ? 'active' : ''}`}
            onClick={() => changeType(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <section className="card">
        <div className="amount-input">
          <span>¥</span>
          <input
            value={amount}
            inputMode="decimal"
            placeholder="0.00"
            aria-label="金额"
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
          />
        </div>

        {type !== 'transfer' && (
          <div className="category-grid">
            {pool.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`category-cell ${categoryId === c.id ? 'active' : ''}`}
                onClick={() => setCategoryId(c.id)}
              >
                <span className="category-emoji" style={{ background: `${c.color}1f` }}>
                  {c.emoji}
                </span>
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        )}

        <div className="form-grid">
          <label className="span-2">
            商户 / 对方
            <input
              value={merchant}
              placeholder={type === 'transfer' ? '例如：转到余额宝' : '例如：美团、星巴克'}
              onChange={(e) => setMerchant(e.target.value)}
            />
          </label>
          <label className="span-2">
            备注
            <input value={note} placeholder="可选，例如：和朋友聚餐" onChange={(e) => setNote(e.target.value)} />
          </label>
          <label>
            时间
            <input
              type="datetime-local"
              value={toDateTimeLocal(time)}
              onChange={(e) => setTime(fromDateTimeLocal(e.target.value))}
            />
          </label>
          <label>
            账户
            <select value={account} onChange={(e) => setAccount(e.target.value)}>
              {accounts.map((acc: Account) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <button type="button" className="btn primary block" disabled={saving} onClick={() => void save()}>
          {saving ? '保存中…' : '保存'}
        </button>
      </section>
    </div>
  );
}
