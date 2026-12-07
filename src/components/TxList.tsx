import { useState } from 'react';
import { db, learnMerchant, updateTxCategory } from '../db';
import { formatAmount, signedYuan } from '../lib/money';
import { dayLabel, formatTime } from '../lib/time';
import type { Category, Tx } from '../types';
import { Modal } from './Modal';
import { TxEditor } from './TxEditor';
import { toast } from './Toast';

const SOURCE_LABEL: Record<Tx['source'], string> = {
  manual: '手动',
  bill: '账单',
  sms: '短信',
  ocr: 'OCR',
};

export function TxList({
  txs,
  categories,
}: {
  txs: Tx[];
  categories: Category[];
}) {
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const [editing, setEditing] = useState<Tx | null>(null);
  const [batchMode, setBatchMode] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [batchCategoryOpen, setBatchCategoryOpen] = useState(false);

  const selectedTxs = txs.filter((tx) => tx.id != null && selected.has(tx.id));
  const batchKind = selectedTxs[0]?.type;
  const batchPool = categories.filter((c) =>
    batchKind === 'transfer' ? c.kind === 'transfer' : c.kind === batchKind
  );

  function toggleSelected(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function openBatchCategory() {
    if (selectedTxs.length === 0) return;
    if (new Set(selectedTxs.map((tx) => tx.type)).size > 1) {
      toast('请选择同一收支类型的记录后再批量改分类');
      return;
    }
    setBatchCategoryOpen(true);
  }

  async function applyBatchCategory(categoryId: string) {
    setBatchCategoryOpen(false);
    const ids = selectedTxs.map((tx) => tx.id!).filter((id) => id != null);
    const finalCategory = batchKind === 'transfer' ? 'transfer' : categoryId;
    try {
      await db.transaction('rw', db.tx, async () => {
        for (const id of ids) {
          await db.tx.update(id, { categoryId: finalCategory });
        }
      });
      for (const tx of selectedTxs) {
        if (tx.type !== 'transfer' && tx.merchant !== '未知商户') {
          await learnMerchant(tx.merchant, finalCategory);
        }
      }
      toast(`已更新 ${ids.length} 笔分类`);
      setSelected(new Set());
      setBatchMode(false);
    } catch (e) {
      toast(`批量修改失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function batchDelete() {
    const ids = selectedTxs.map((tx) => tx.id!).filter((id) => id != null);
    if (ids.length === 0) return;
    if (!window.confirm(`删除选中的 ${ids.length} 笔记录？`)) return;
    try {
      await db.tx.bulkDelete(ids);
      toast(`已删除 ${ids.length} 笔`);
      setSelected(new Set());
      setBatchMode(false);
    } catch (e) {
      toast(`批量删除失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const groups: Array<{ key: string; label: string; items: Tx[]; expense: number }> = [];
  for (const tx of txs) {
    const key = new Date(tx.time).toDateString();
    let group = groups.find((g) => g.key === key);
    if (!group) {
      group = { key, label: dayLabel(tx.time), items: [], expense: 0 };
      groups.push(group);
    }
    group.items.push(tx);
    if (tx.type === 'expense') group.expense += tx.amount;
  }

  async function changeCategory(tx: Tx, categoryId: string) {
    await updateTxCategory(tx, categoryId);
    toast('已更新分类，并记住该商户');
  }

  async function remove(tx: Tx) {
    if (tx.id == null) return;
    if (!window.confirm(`删除「${tx.merchant}」这笔记录？`)) return;
    await db.tx.delete(tx.id);
    toast('已删除');
  }

  if (txs.length === 0) {
    return (
      <div className="empty-card">
        <div className="empty-emoji">🍃</div>
        <p className="empty-title">这个月还没有记录</p>
        <p className="empty-sub">手动记一笔，或导入支付宝 / 微信账单</p>
      </div>
    );
  }

  return (
    <div className="tx-groups">
      <div className="list-toolbar">
        <span>{txs.length} 笔记录</span>
        <button
          type="button"
          className="mini-btn"
          onClick={() => {
            setBatchMode((v) => !v);
            setSelected(new Set());
          }}
        >
          {batchMode ? '完成' : '批量管理'}
        </button>
      </div>

      {groups.map((group) => (
        <section className="day-group" key={group.key}>
          <div className="day-head">
            <span>{group.label}</span>
            {group.expense > 0 && <span>支出 ¥{formatAmount(group.expense)}</span>}
          </div>
          <div className="tx-card">
            {group.items.map((tx) => {
              const cat = catMap.get(tx.categoryId);
              const options = categories.filter((c) =>
                tx.type === 'transfer' ? c.kind === 'transfer' : c.kind === tx.type
              );
              return (
                <div className={`tx-row ${batchMode ? 'batch' : ''}`} key={tx.id ?? `${tx.hash}-${tx.time}`}>
                  {batchMode && (
                    <input
                      type="checkbox"
                      className="tx-check"
                      aria-label={`选择 ${tx.merchant}`}
                      checked={tx.id != null && selected.has(tx.id)}
                      onChange={() => {
                        if (tx.id != null) toggleSelected(tx.id);
                      }}
                    />
                  )}
                  <div
                    className="tx-emoji"
                    style={{ background: cat ? `${cat.color}1f` : '#f1f3f5' }}
                    aria-hidden
                  >
                    {cat?.emoji ?? '🧾'}
                  </div>
                  <div className="tx-main">
                    <div className="tx-merchant">{tx.merchant}</div>
                    <div className="tx-meta">
                      {batchMode ? (
                        <span className="chip-static">
                          {cat?.emoji} {cat?.name ?? '未分类'}
                        </span>
                      ) : (
                        <select
                          className="chip-select"
                          value={tx.categoryId}
                          aria-label="修改分类"
                          onChange={(e) => void changeCategory(tx, e.target.value)}
                        >
                          {options.map((c) => (
                            <option value={c.id} key={c.id}>
                              {c.emoji} {c.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <span className="tx-time">{formatTime(tx.time)}</span>
                      <span className={`tx-source source-${tx.source}`}>{SOURCE_LABEL[tx.source]}</span>
                      {tx.note && <span className="tx-note" title={tx.note}>{tx.note}</span>}
                    </div>
                  </div>
                  <div className={`tx-amount amount-${tx.type}`}>
                    {signedYuan(tx.amount, tx.type)}
                  </div>
                  {!batchMode && (
                    <div className="tx-actions">
                      <button
                        type="button"
                        className="tx-icon-btn"
                        aria-label="编辑"
                        onClick={() => setEditing(tx)}
                      >
                        ✎
                      </button>
                      <button type="button" className="tx-del" aria-label="删除" onClick={() => void remove(tx)}>
                        ×
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {editing && (
        <TxEditor tx={editing} categories={categories} onClose={() => setEditing(null)} />
      )}

      {batchMode && (
        <div className="batch-bar">
          <span className="batch-count">已选 {selectedTxs.length} 笔</span>
          <div className="batch-actions">
            <button
              type="button"
              className="mini-btn"
              disabled={selectedTxs.length === 0}
              onClick={openBatchCategory}
            >
              改分类
            </button>
            <button
              type="button"
              className="mini-btn danger"
              disabled={selectedTxs.length === 0}
              onClick={() => void batchDelete()}
            >
              删除
            </button>
            <button
              type="button"
              className="mini-btn"
              onClick={() => {
                setBatchMode(false);
                setSelected(new Set());
              }}
            >
              取消
            </button>
          </div>
        </div>
      )}

      {batchCategoryOpen && (
        <Modal title="批量修改分类" onClose={() => setBatchCategoryOpen(false)}>
          <p className="hint-text">已选 {selectedTxs.length} 笔，选择一个新分类：</p>
          <div className="cat-chips batch-cats">
            {batchPool.map((c) => (
              <button
                type="button"
                className="cat-chip"
                key={c.id}
                onClick={() => void applyBatchCategory(c.id)}
              >
                {c.emoji} {c.name}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
