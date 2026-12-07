import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, learnMerchant } from '../db';
import { parseAmount } from '../lib/money';
import { fromDateTimeLocal, toDateTimeLocal } from '../lib/time';
import type { Category, Tx, TxType } from '../types';
import { toast } from './Toast';

export function TxEditor({
  tx,
  categories,
  onClose,
}: {
  tx: Tx;
  categories: Category[];
  onClose: () => void;
}) {
  const accounts = useLiveQuery(() => db.accounts.toArray(), []) ?? [];

  const [type, setType] = useState<TxType>(tx.type);
  const [amount, setAmount] = useState(String(tx.amount));
  const [merchant, setMerchant] = useState(tx.merchant);
  const [categoryId, setCategoryId] = useState(tx.categoryId);
  const [note, setNote] = useState(tx.note ?? '');
  const [time, setTime] = useState(tx.time);
  const [account, setAccount] = useState(tx.account ?? '');
  const [saving, setSaving] = useState(false);

  const pool = categories.filter((c) =>
    type === 'transfer' ? c.kind === 'transfer' : c.kind === type
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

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
    if (tx.id == null) return;

    const finalMerchant = merchant.trim() || '未知商户';
    const finalCategory = type === 'transfer' ? 'transfer' : categoryId;
    const shouldLearn =
      type !== 'transfer' &&
      (finalMerchant !== tx.merchant || finalCategory !== tx.categoryId);

    setSaving(true);
    try {
      await db.tx.update(tx.id, {
        time,
        type,
        amount: value,
        merchant: finalMerchant,
        categoryId: finalCategory,
        note: note.trim() || undefined,
        account: account || undefined,
      });
      if (shouldLearn) await learnMerchant(finalMerchant, finalCategory);
      toast('已保存修改');
      onClose();
    } catch (e) {
      toast(`保存失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="tx-editor-title">
        <div className="modal-head">
          <h2 id="tx-editor-title">编辑记录</h2>
          <button type="button" className="modal-close" aria-label="关闭" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="form-grid">
          <label>
            类型
            <select value={type} onChange={(e) => changeType(e.target.value as TxType)}>
              <option value="expense">支出</option>
              <option value="income">收入</option>
              <option value="transfer">转账</option>
            </select>
          </label>
          <label>
            金额
            <input
              value={amount}
              inputMode="decimal"
              placeholder="0.00"
              onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ''))}
            />
          </label>
          <label className="span-2">
            商户 / 对方
            <input value={merchant} onChange={(e) => setMerchant(e.target.value)} />
          </label>
          {type !== 'transfer' && (
            <label>
              分类
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {pool.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.emoji} {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            账户
            <select value={account} onChange={(e) => setAccount(e.target.value)}>
              <option value="">未指定</option>
              {accounts.map((acc) => (
                <option value={acc.id} key={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            时间
            <input
              type="datetime-local"
              value={toDateTimeLocal(time)}
              onChange={(e) => setTime(fromDateTimeLocal(e.target.value))}
            />
          </label>
          <label className={type === 'transfer' ? 'span-2' : ''}>
            备注
            <input value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn primary" disabled={saving} onClick={() => void save()}>
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </div>
    </div>
  );
}
