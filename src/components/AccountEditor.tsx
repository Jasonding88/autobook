import { useState } from 'react';
import { saveAccount } from '../db';
import { txHash } from '../lib/hash';
import type { Account } from '../types';
import { Modal } from './Modal';
import { toast } from './Toast';

export function AccountEditor({ account, onClose }: { account: Account | null; onClose: () => void }) {
  const isNew = account == null;
  const [name, setName] = useState(account?.name ?? '');
  const [saving, setSaving] = useState(false);

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      toast('请输入账户名称');
      return;
    }
    setSaving(true);
    try {
      await saveAccount({
        id: account?.id ?? `custom-account-${txHash(['account', trimmed, Date.now()])}`,
        name: trimmed,
        builtin: account?.builtin,
      });
      toast(isNew ? '账户已添加' : '账户已更新');
      onClose();
    } catch (e) {
      toast(`保存失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title={isNew ? '添加账户' : '编辑账户'} onClose={onClose}>
      <div className="form-grid">
        <label className="span-2">
          账户名称
          <input
            value={name}
            placeholder="例如：招商银行卡"
            onChange={(e) => setName(e.target.value)}
          />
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
