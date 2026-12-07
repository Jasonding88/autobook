import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { AccountEditor } from '../components/AccountEditor';
import { CategoryEditor } from '../components/CategoryEditor';
import { toast } from '../components/Toast';
import { db, deleteAccount, deleteCategory, getAiSettings, saveAiSettings, setMonthlyBudget } from '../db';
import { clearAll, exportCsv, exportJson, importJson } from '../lib/backup';
import { testAi } from '../lib/llm';
import { parseAmount } from '../lib/money';
import { canInstall, isIOS, isStandalone, promptInstall, subscribeInstall } from '../lib/pwa';
import { requestPersistentStorage } from '../lib/storage';
import { formatDateTime, monthKey, monthLabel, startOfMonth } from '../lib/time';
import type { Account, AiSettings, Category } from '../types';

export function Settings() {
  const [ai, setAi] = useState<AiSettings | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState('');
  const [busy, setBusy] = useState('');

  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? [];
  const accounts = useLiveQuery(() => db.accounts.toArray(), []) ?? [];
  const txCount = useLiveQuery(() => db.tx.count(), []) ?? 0;

  const [editingCategory, setEditingCategory] = useState<Category | 'new' | null>(null);
  const [editingAccount, setEditingAccount] = useState<Account | 'new' | null>(null);

  const [installable, setInstallable] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [persisted, setPersisted] = useState(false);

  const lastBackupAt =
    useLiveQuery(async () => {
      const row = await db.meta.get('lastBackupAt');
      return typeof row?.value === 'number' ? row.value : null;
    }, []) ?? null;

  const currentMonth = startOfMonth(Date.now());
  const currentMonthKey = monthKey(currentMonth);
  const budgetRow = useLiveQuery(
    () => db.budgets.where('month').equals(currentMonthKey).first(),
    [currentMonthKey]
  );
  const [budgetInput, setBudgetInput] = useState('');

  useEffect(() => {
    setBudgetInput(budgetRow?.amount ? String(budgetRow.amount) : '');
  }, [budgetRow?.amount]);

  useEffect(() => {
    void getAiSettings().then(setAi);
    void requestPersistentStorage().then(setPersisted);
  }, []);

  async function saveBudget() {
    const raw = budgetInput.trim();
    const value = raw ? parseAmount(raw) : null;
    if (raw && value == null) {
      toast('请输入有效的预算金额');
      return;
    }
    await setMonthlyBudget(currentMonthKey, value);
    toast(value ? '本月预算已保存' : '预算已清除');
  }

  useEffect(() => {
    setInstallable(canInstall());
    setInstalled(isStandalone());
    return subscribeInstall(() => {
      setInstallable(canInstall());
      setInstalled(isStandalone());
    });
  }, []);

  async function handleInstall() {
    const result = await promptInstall();
    if (result === 'accepted') toast('已开始安装');
    else if (result === 'dismissed') toast('已取消安装');
    else toast('请使用浏览器菜单中的「安装应用 / 添加到主屏幕」');
  }

  async function persistAi(next: AiSettings) {
    setAi(next);
    await saveAiSettings(next);
    toast('AI 设置已保存');
  }

  async function handleTest() {
    if (!ai) return;
    setTesting(true);
    setTestResult('');
    try {
      const reply = await testAi(ai);
      setTestResult(`连接成功，模型回复：${reply}`);
    } catch (e) {
      setTestResult(`连接失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setTesting(false);
    }
  }

  async function handleImportFile(file: File) {
    setBusy('import');
    try {
      const count = await importJson(file);
      toast(count > 0 ? `已合并 ${count} 笔记录` : '没有新增记录（可能已存在）');
    } catch (e) {
      toast(`导入失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy('');
    }
  }

  async function handleClear() {
    if (!window.confirm('确认清空所有交易记录和商户记忆？此操作不可恢复，建议先导出备份。')) return;
    setBusy('clear');
    try {
      await clearAll();
      toast('已清空全部流水');
    } finally {
      setBusy('');
    }
  }

  async function handleExportJson() {
    setBusy('json');
    try {
      const count = await exportJson();
      toast(`已导出 ${count} 笔记录`);
    } finally {
      setBusy('');
    }
  }

  async function handleExportCsv() {
    setBusy('csv');
    try {
      const count = await exportCsv();
      toast(`已导出 ${count} 笔记录`);
    } finally {
      setBusy('');
    }
  }

  async function removeCategory(category: Category) {
    const fallback = category.kind === 'income' ? '其他收入' : '其他';
    if (!window.confirm(`删除分类「${category.name}」？相关流水会迁移到「${fallback}」。`)) return;
    try {
      await deleteCategory(category.id);
      toast('分类已删除');
    } catch (e) {
      toast(`删除失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function removeAccount(account: Account) {
    if (!window.confirm(`删除账户「${account.name}」？相关流水会变为「未指定账户」。`)) return;
    try {
      await deleteAccount(account.id);
      toast('账户已删除');
    } catch (e) {
      toast(`删除失败：${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const expenseCats = categories.filter((c) => c.kind === 'expense');
  const incomeCats = categories.filter((c) => c.kind === 'income');

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>设置</h1>
          <p className="page-sub">数据都在本机，随时可备份</p>
        </div>
      </header>

      <section className="card">
        <h2 className="card-title">安装到手机</h2>
        {installed ? (
          <p className="hint-text">当前已在应用模式下运行，可全屏使用。</p>
        ) : (
          <>
            <p className="hint-text">
              安装后可全屏使用、离线打开；Android 上还能把短信 / 通知分享到轻记账。
            </p>
            {isIOS() && (
              <p className="hint-text">
                iPhone / iPad：用 Safari 打开 → 分享 → 添加到主屏幕。iOS 不支持短信分享目标，短信内容请复制后粘贴。
              </p>
            )}
            <div className="row-actions">
              {installable ? (
                <button type="button" className="btn primary" onClick={() => void handleInstall()}>
                  安装轻记账
                </button>
              ) : (
                <span className="hint-text">
                  在 Chrome / Edge 菜单选择「安装应用」或「添加到主屏幕」。
                </span>
              )}
            </div>
          </>
        )}
      </section>

      <section className="card">
        <h2 className="card-title">月度预算</h2>
        <p className="hint-text">
          为 {monthLabel(currentMonth)} 设置总支出预算，首页会显示使用进度和超支提醒。
        </p>
        <div className="form-grid">
          <label className="span-2">
            预算金额（元）
            <input
              inputMode="decimal"
              value={budgetInput}
              placeholder="例如 5000"
              onChange={(e) => setBudgetInput(e.target.value.replace(/[^\d.,]/g, ''))}
            />
          </label>
        </div>
        <div className="row-actions">
          <button type="button" className="btn primary" onClick={() => void saveBudget()}>
            保存预算
          </button>
          {budgetRow && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setBudgetInput('');
                void setMonthlyBudget(currentMonthKey, null);
                toast('预算已清除');
              }}
            >
              清除
            </button>
          )}
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">AI 辅助分类</h2>
        <p className="hint-text">
          关键词规则无法判断时，才会调用大模型（OpenAI 兼容接口）。API Key 仅保存在本机浏览器。
        </p>
        {ai && (
          <>
            <label className="switch-row">
              <div>
                <strong>启用 AI 辅助分类</strong>
                <span>导入账单时自动为低置信度记录分类</span>
              </div>
              <input
                type="checkbox"
                checked={ai.enabled}
                onChange={(e) => setAi({ ...ai, enabled: e.target.checked })}
              />
            </label>
            <div className="form-grid">
              <label className="span-2">
                接口地址
                <input
                  value={ai.baseUrl}
                  placeholder="https://api.openai.com/v1"
                  onChange={(e) => setAi({ ...ai, baseUrl: e.target.value })}
                />
              </label>
              <label>
                模型
                <input value={ai.model} onChange={(e) => setAi({ ...ai, model: e.target.value })} />
              </label>
              <label>
                API Key
                <div className="key-row">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={ai.apiKey}
                    placeholder="sk-..."
                    onChange={(e) => setAi({ ...ai, apiKey: e.target.value })}
                  />
                  <button type="button" className="key-toggle" onClick={() => setShowKey((v) => !v)}>
                    {showKey ? '隐藏' : '显示'}
                  </button>
                </div>
              </label>
            </div>
            <div className="row-actions">
              <button type="button" className="btn primary" onClick={() => void persistAi(ai)}>
                保存
              </button>
              <button type="button" className="btn ghost" disabled={testing} onClick={() => void handleTest()}>
                {testing ? '测试中…' : '测试连接'}
              </button>
            </div>
            {testResult && <p className="hint-text">{testResult}</p>}
          </>
        )}
      </section>

      <section className="card">
        <div className="card-title-row">
          <h2 className="card-title">分类管理</h2>
          <button type="button" className="mini-btn" onClick={() => setEditingCategory('new')}>
            + 添加分类
          </button>
        </div>
        <p className="hint-text">内置分类可改名、换图标或颜色；自定义分类可删除，相关流水会自动迁移到默认分类。</p>

        <div className="cat-section">
          <span className="cat-section-label">支出分类</span>
          <div className="manage-list">
            {expenseCats.map((c) => (
              <div className="manage-row" key={c.id}>
                <span className="manage-emoji" style={{ background: `${c.color}1f` }}>
                  {c.emoji}
                </span>
                <span className="manage-name">{c.name}</span>
                {c.builtin && <span className="badge soft">内置</span>}
                <button type="button" className="mini-btn" onClick={() => setEditingCategory(c)}>
                  编辑
                </button>
                {!c.builtin && (
                  <button
                    type="button"
                    className="mini-btn danger"
                    onClick={() => void removeCategory(c)}
                  >
                    删除
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="cat-section">
          <span className="cat-section-label">收入分类</span>
          <div className="manage-list">
            {incomeCats.map((c) => (
              <div className="manage-row" key={c.id}>
                <span className="manage-emoji" style={{ background: `${c.color}1f` }}>
                  {c.emoji}
                </span>
                <span className="manage-name">{c.name}</span>
                {c.builtin && <span className="badge soft">内置</span>}
                <button type="button" className="mini-btn" onClick={() => setEditingCategory(c)}>
                  编辑
                </button>
                {!c.builtin && (
                  <button
                    type="button"
                    className="mini-btn danger"
                    onClick={() => void removeCategory(c)}
                  >
                    删除
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="card-title-row section-gap">
          <h2 className="card-title">账户管理</h2>
          <button type="button" className="mini-btn" onClick={() => setEditingAccount('new')}>
            + 添加账户
          </button>
        </div>
        <p className="hint-text">内置账户可改名；自定义账户可删除，相关流水会变为「未指定账户」。</p>
        <div className="manage-list">
          {accounts.map((a) => (
            <div className="manage-row" key={a.id}>
              <span className="manage-emoji" style={{ background: '#eef2f5' }}>
                💳
              </span>
              <span className="manage-name">{a.name}</span>
              {a.builtin && <span className="badge soft">内置</span>}
              <button type="button" className="mini-btn" onClick={() => setEditingAccount(a)}>
                编辑
              </button>
              {!a.builtin && (
                <button
                  type="button"
                  className="mini-btn danger"
                  onClick={() => void removeAccount(a)}
                >
                  删除
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 className="card-title">数据与备份</h2>
        <p className="hint-text">
          当前共 {txCount} 笔记录，数据保存在本浏览器的 IndexedDB 中。
        </p>
        <p className="hint-text">
          上次备份：{lastBackupAt ? formatDateTime(lastBackupAt) : '从未备份'}
          {txCount > 0 && (!lastBackupAt || Date.now() - lastBackupAt > 14 * 86400000) && (
            <span className="warning-text">（已超过 14 天，建议立即导出）</span>
          )}
        </p>
        <p className="hint-text">
          存储保护：{persisted ? '已开启持久化，浏览器不会主动清理账本' : '未开启，清理浏览器数据会丢失账本'}
        </p>
        <div className="button-grid">
          <button type="button" className="btn ghost" disabled={busy !== ''} onClick={() => void handleExportJson()}>
            {busy === 'json' ? '导出中…' : '导出 JSON 备份'}
          </button>
          <button type="button" className="btn ghost" disabled={busy !== ''} onClick={() => void handleExportCsv()}>
            {busy === 'csv' ? '导出中…' : '导出 CSV 表格'}
          </button>
          <label className={`btn ghost file-btn ${busy !== '' ? 'disabled' : ''}`}>
            {busy === 'import' ? '导入中…' : '导入 JSON 备份'}
            <input
              type="file"
              accept="application/json,.json"
              hidden
              disabled={busy !== ''}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleImportFile(file);
              }}
            />
          </label>
          <button
            type="button"
            className="btn danger"
            disabled={busy !== ''}
            onClick={() => void handleClear()}
          >
            清空全部流水
          </button>
        </div>
      </section>

      <section className="card about-card">
        <h2 className="card-title">关于轻记账</h2>
        <p>
          这是一个本地优先的自动记账应用：没有账号、没有云端，所有交易与设置只存在你的浏览器里。
          账单文件在本地解析，不会上传；AI 分类只在你主动配置并开启后，才把「商户 + 金额」发送给你选定的模型服务。
        </p>
      </section>

      {editingCategory && (
        <CategoryEditor
          category={editingCategory === 'new' ? null : editingCategory}
          onClose={() => setEditingCategory(null)}
        />
      )}
      {editingAccount && (
        <AccountEditor
          account={editingAccount === 'new' ? null : editingAccount}
          onClose={() => setEditingAccount(null)}
        />
      )}
    </div>
  );
}
