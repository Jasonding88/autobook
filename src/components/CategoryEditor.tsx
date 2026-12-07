import { useState } from 'react';
import { saveCategory } from '../db';
import { txHash } from '../lib/hash';
import { CATEGORY_COLORS } from '../seed';
import type { Category, CategoryKind } from '../types';
import { Modal } from './Modal';
import { toast } from './Toast';

export function CategoryEditor({
  category,
  defaultKind = 'expense',
  onClose,
}: {
  category: Category | null;
  defaultKind?: CategoryKind;
  onClose: () => void;
}) {
  const isNew = category == null;
  const [name, setName] = useState(category?.name ?? '');
  const [emoji, setEmoji] = useState(category?.emoji ?? '🏷️');
  const [kind, setKind] = useState<CategoryKind>(category?.kind ?? defaultKind);
  const [color, setColor] = useState(category?.color ?? CATEGORY_COLORS[0]);
  const [saving, setSaving] = useState(false);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      toast('请输入分类名称');
      return;
    }
    setSaving(true);
    try {
      if (category) {
        await saveCategory({
          ...category,
          name: trimmed,
          emoji: emoji.trim() || '🏷️',
          color,
        });
        toast('分类已更新');
      } else {
        await saveCategory({
          id: `custom-${txHash([kind, trimmed, Date.now()])}`,
          name: trimmed,
          emoji: emoji.trim() || '🏷️',
          color,
          kind,
        });
        toast('分类已添加');
      }
      onClose();
    } catch (e) {
      toast(`保存失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={isNew ? '添加分类' : '编辑分类'} onClose={onClose}>
      <div className="form-grid">
        <label>
          名称
          <input value={name} placeholder="例如：健身" onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          图标（Emoji）
          <input value={emoji} maxLength={4} onChange={(e) => setEmoji(e.target.value)} />
        </label>
        <label>
          类型
          {isNew ? (
            <select value={kind} onChange={(e) => setKind(e.target.value as CategoryKind)}>
              <option value="expense">支出</option>
              <option value="income">收入</option>
            </select>
          ) : (
            <input value={kind === 'income' ? '收入' : kind === 'transfer' ? '转账' : '支出'} disabled />
          )}
        </label>
        <label>
          颜色
          <div className="color-swatches">
            {CATEGORY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={`color-swatch ${color === c ? 'active' : ''}`}
                style={{ background: c }}
                aria-label={`选择颜色 ${c}`}
                onClick={() => setColor(c)}
              />
            ))}
          </div>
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
    </Modal>
  );
}
