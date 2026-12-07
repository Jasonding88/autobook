import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { toast } from '../components/Toast';
import { db, getAiSettings, learnMerchant } from '../db';
import { parseBillTable, parseBillText, prepareImport, readBillFile } from '../lib/bill';
import { classify } from '../lib/classify';
import { txHash } from '../lib/hash';
import { enrichWithAi } from '../lib/llm';
import { formatAmount, parseAmount } from '../lib/money';
import { parseReceiptText, recognizeImage } from '../lib/ocr';
import { parseSms } from '../lib/sms';
import { formatDate, formatTime, fromDateTimeLocal, toDateTimeLocal } from '../lib/time';
import type { Account, Category, ParsedTx, TxSource, TxType } from '../types';

type SubTab = 'bill' | 'ocr' | 'sms';

interface Draft {
  amount: string;
  merchant: string;
  type: TxType;
  categoryId: string;
  time: number;
  note: string;
  account: string;
}

const SUB_TABS: Array<{ id: SubTab; label: string; emoji: string }> = [
  { id: 'bill', label: '账单文件', emoji: '📄' },
  { id: 'ocr', label: '截图识别', emoji: '📷' },
  { id: 'sms', label: '短信解析', emoji: '💬' },
];

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** 识别结果确认表单：OCR 与短信共用 */
function DraftForm({
  draft,
  onChange,
  onSave,
  categories,
  accounts,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  onSave: () => void;
  categories: Category[];
  accounts: Account[];
}) {
  const options = categories.filter((c) =>
    draft.type === 'transfer' ? c.kind === 'transfer' : c.kind === draft.type
  );

  function changeType(next: TxType) {
    const pool = categories.filter((c) =>
      next === 'transfer' ? c.kind === 'transfer' : c.kind === next
    );
    onChange({
      ...draft,
      type: next,
      categoryId: pool.some((c) => c.id === draft.categoryId) ? draft.categoryId : (pool[0]?.id ?? draft.categoryId),
    });
  }

  return (
    <div className="draft-card">
      <div className="draft-title">识别结果 · 确认后入账</div>
      <div className="form-grid">
        <label>
          类型
          <select value={draft.type} onChange={(e) => changeType(e.target.value as TxType)}>
            <option value="expense">支出</option>
            <option value="income">收入</option>
            <option value="transfer">转账</option>
          </select>
        </label>
        <label>
          金额
          <input
            value={draft.amount}
            inputMode="decimal"
            placeholder="0.00"
            onChange={(e) => onChange({ ...draft, amount: e.target.value.replace(/[^\d.,]/g, '') })}
          />
        </label>
        <label className="span-2">
          商户
          <input value={draft.merchant} onChange={(e) => onChange({ ...draft, merchant: e.target.value })} />
        </label>
        <label>
          分类
          <select value={draft.categoryId} onChange={(e) => onChange({ ...draft, categoryId: e.target.value })}>
            {options.map((c) => (
              <option value={c.id} key={c.id}>
                {c.emoji} {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          账户
          <select value={draft.account} onChange={(e) => onChange({ ...draft, account: e.target.value })}>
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
            value={toDateTimeLocal(draft.time)}
            onChange={(e) => onChange({ ...draft, time: fromDateTimeLocal(e.target.value) })}
          />
        </label>
        <label>
          备注
          <input value={draft.note} onChange={(e) => onChange({ ...draft, note: e.target.value })} />
        </label>
      </div>
      <button type="button" className="btn primary block" onClick={onSave}>
        确认入账
      </button>
    </div>
  );
}

export function Import({ initialText = '' }: { initialText?: string }) {
  const [subTab, setSubTab] = useState<SubTab>(initialText ? 'sms' : 'bill');
  const categories = useLiveQuery(() => db.categories.toArray(), []) ?? [];
  const accounts = useLiveQuery(() => db.accounts.toArray(), []) ?? [];

  // 账单文件导入
  const [billFile, setBillFile] = useState<File | null>(null);
  const [billBusy, setBillBusy] = useState(false);
  const [billError, setBillError] = useState('');
  const [billFormat, setBillFormat] = useState('');
  const [billRows, setBillRows] = useState<ParsedTx[]>([]);
  const [billSkipped, setBillSkipped] = useState<Array<{ reason: string; raw: string }>>([]);
  const [aiCount, setAiCount] = useState(0);
  const [excluded, setExcluded] = useState<Set<number>>(new Set());

  // 截图 OCR
  const [ocrImage, setOcrImage] = useState('');
  const [ocrText, setOcrText] = useState('');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState('');
  const [ocrError, setOcrError] = useState('');
  const [ocrDraft, setOcrDraft] = useState<Draft | null>(null);

  // 短信文本
  const [smsText, setSmsText] = useState(initialText);
  const [smsError, setSmsError] = useState('');
  const [smsDraft, setSmsDraft] = useState<Draft | null>(null);

  useEffect(() => {
    return () => {
      if (ocrImage) URL.revokeObjectURL(ocrImage);
    };
  }, [ocrImage]);

  const pending = billRows.filter((row, index) => !row.duplicate && !excluded.has(index));
  const dupCount = billRows.filter((row) => row.duplicate).length;
  const excludedCount = billRows.filter((row, index) => !row.duplicate && excluded.has(index)).length;
  const pendingExpense = pending
    .filter((r) => r.type === 'expense')
    .reduce((sum, r) => sum + r.amount, 0);

  function toggleRow(index: number) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function selectAllRows() {
    setExcluded(new Set());
  }

  function deselectAllRows() {
    setExcluded(
      new Set(billRows.map((row, index) => (row.duplicate ? -1 : index)).filter((index) => index >= 0))
    );
  }

  function updateRowCategory(index: number, categoryId: string) {
    setBillRows((prev) =>
      prev.map((row, i) =>
        i === index ? { ...row, categoryId, confidence: 1, reason: '手动选择' } : row
      )
    );
  }

  async function handleBillFile(file: File) {
    setBillFile(file);
    setBillBusy(true);
    setBillError('');
    setBillRows([]);
    setBillSkipped([]);
    setBillFormat('');
    setAiCount(0);
    setExcluded(new Set());
    try {
      const source = await readBillFile(file);
      const result = source.kind === 'table' ? parseBillTable(source.table, source.cue) : parseBillText(source.text);
      let prepared = await prepareImport(result.rows);
      const settings = await getAiSettings();
      if (settings.enabled && settings.apiKey) {
        const enriched = await enrichWithAi(prepared, categories, settings);
        prepared = enriched.txs;
        setAiCount(enriched.aiCount);
      }
      setBillFormat(result.format);
      setBillRows(prepared);
      setBillSkipped(result.skipped);
      if (prepared.length === 0) setBillError('账单中没有解析到有效交易记录');
    } catch (e) {
      setBillError(errorText(e));
    } finally {
      setBillBusy(false);
    }
  }

  async function confirmBillImport() {
    if (pending.length === 0) return;
    setBillBusy(true);
    try {
      await db.tx.bulkAdd(
        pending.map((row) => ({
          hash: row.hash,
          time: row.time,
          type: row.type,
          amount: row.amount,
          categoryId: row.categoryId,
          merchant: row.merchant,
          note: row.note,
          source: 'bill' as TxSource,
          raw: row.raw,
          createdAt: Date.now(),
        }))
      );
      toast(`已导入 ${pending.length} 笔`);
      setBillRows([]);
      setBillFile(null);
    } catch (e) {
      toast(`导入失败：${errorText(e)}`);
    } finally {
      setBillBusy(false);
    }
  }

  async function draftFromReceipt(text: string) {
    const info = parseReceiptText(text);
    const c = await classify({ merchant: info.merchant, note: 'OCR 识别', type: 'expense' });
    setOcrDraft({
      amount: info.amount != null ? String(info.amount) : '',
      merchant: info.merchant,
      type: 'expense',
      categoryId: c.categoryId,
      time: info.time ?? Date.now(),
      note: 'OCR 识别',
      account: accounts[0]?.id ?? 'alipay',
    });
  }

  async function handleOcrFile(file: File) {
    setOcrBusy(true);
    setOcrProgress('正在加载中文识别模型…');
    setOcrError('');
    setOcrDraft(null);
    setOcrImage(URL.createObjectURL(file));
    try {
      const text = await recognizeImage(file, (progress, status) => {
        setOcrProgress(status === 'recognizing text' ? `识别中 ${Math.round(progress * 100)}%` : '正在加载中文识别模型…');
      });
      setOcrText(text);
      await draftFromReceipt(text);
    } catch (e) {
      setOcrError(`识别失败：${errorText(e)}。可联网重试，或把截图中的文字粘贴到下方解析。`);
    } finally {
      setOcrBusy(false);
      setOcrProgress('');
    }
  }

  async function handleParseSms() {
    setSmsError('');
    setSmsDraft(null);
    const result = parseSms(smsText);
    if (!result.ok) {
      setSmsError(result.error);
      return;
    }
    const c = await classify({
      merchant: result.data.merchant,
      note: result.data.note,
      type: result.data.type,
    });
    setSmsDraft({
      amount: String(result.data.amount),
      merchant: result.data.merchant,
      type: result.data.type,
      categoryId: c.categoryId,
      time: result.data.time,
      note: result.data.note,
      account: 'bank',
    });
  }

  async function saveDraft(draft: Draft, source: TxSource): Promise<boolean> {
    const value = parseAmount(draft.amount);
    if (value == null) {
      toast('请输入有效金额');
      return false;
    }
    const merchant = draft.merchant.trim() || '未知商户';
    const categoryId = draft.type === 'transfer' ? 'transfer' : draft.categoryId;
    await db.tx.add({
      hash: txHash([source, Date.now(), value.toFixed(2), merchant, Math.random().toString(36).slice(2)]),
      time: draft.time,
      type: draft.type,
      amount: value,
      categoryId,
      merchant,
      note: draft.note.trim() || undefined,
      source,
      account: draft.account || undefined,
      createdAt: Date.now(),
    });
    if (draft.type !== 'transfer' && merchant !== '未知商户') {
      await learnMerchant(merchant, categoryId);
    }
    toast('已入账');
    return true;
  }

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>自动导入</h1>
          <p className="page-sub">账单、截图、短信，识别后自动分类</p>
        </div>
      </header>

      <div className="subtabs" role="tablist">
        {SUB_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            className={`subtab ${subTab === tab.id ? 'active' : ''}`}
            onClick={() => setSubTab(tab.id)}
          >
            <span aria-hidden>{tab.emoji}</span>
            {tab.label}
          </button>
        ))}
      </div>

      {subTab === 'bill' && (
        <section className="card">
          <label className={`upload-zone ${billBusy ? 'busy' : ''}`}>
            <input
              type="file"
              accept=".csv,.txt,.zip,.xlsx,text/csv,application/zip"
              hidden
              disabled={billBusy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleBillFile(file);
              }}
            />
            <span className="upload-emoji" aria-hidden>📄</span>
            <strong>
              {billBusy ? '正在解析账单…' : billFile ? billFile.name : '选择支付宝 / 微信账单文件'}
            </strong>
            <span className="upload-hint">支持 CSV / TXT / ZIP（未加密）/ Excel，自动识别编码、去重与分类</span>
          </label>

          <details className="howto">
            <summary>账单从哪里导出？</summary>
            <p>支付宝：我的 → 账单 → 右上角 → 开具交易流水证明，选择「用于个人对账」，可直接导入压缩包或解压后的 CSV。</p>
            <p>微信：我 → 服务 → 钱包 → 账单 → 常见问题 → 下载账单 → 用于个人对账。微信压缩包有密码，需先在电脑解压，再导入 CSV。</p>
          </details>

          {billError && <p className="error-text">{billError}</p>}

          {billRows.length > 0 && (
            <div className="import-result">
              <div className="result-head">
                <span className="badge">{billFormat}</span>
                <span>{billRows.length} 笔解析成功</span>
                {aiCount > 0 && <span className="badge ai">AI 分类 {aiCount}</span>}
              </div>
              <div className="result-stats">
                <div>
                  <span>可导入</span>
                  <strong>{pending.length}</strong>
                </div>
                <div>
                  <span>排除 / 重复</span>
                  <strong>{excludedCount + dupCount}</strong>
                </div>
                <div>
                  <span>支出合计</span>
                  <strong>¥{formatAmount(pendingExpense)}</strong>
                </div>
              </div>

              <div className="preview-toolbar">
                <span>共 {billRows.length} 笔，已选 {pending.length} 笔</span>
                <div className="preview-toolbar-actions">
                  <button type="button" className="mini-btn" onClick={selectAllRows}>
                    全选
                  </button>
                  <button type="button" className="mini-btn" onClick={deselectAllRows}>
                    全不选
                  </button>
                </div>
              </div>

              <div className="preview-list scrollable">
                {billRows.map((row, index) => {
                  const isExcluded = excluded.has(index);
                  const disabled = row.duplicate;
                  return (
                    <div
                      className={`preview-row ${disabled || isExcluded ? 'muted' : ''}`}
                      key={`${row.hash}-${index}`}
                    >
                      <input
                        type="checkbox"
                        className="preview-check"
                        aria-label={disabled ? '重复记录，不可导入' : '选择导入'}
                        checked={!disabled && !isExcluded}
                        disabled={disabled}
                        onChange={() => toggleRow(index)}
                      />
                      <span className="preview-time">
                        {formatDate(row.time).slice(5)} {formatTime(row.time)}
                      </span>
                      <span className="preview-merchant">{row.merchant}</span>
                      <select
                        className="preview-cat-select"
                        value={row.categoryId}
                        disabled={disabled}
                        aria-label="导入分类"
                        onChange={(e) => updateRowCategory(index, e.target.value)}
                      >
                        {categories
                          .filter((c) =>
                            row.type === 'transfer' ? c.kind === 'transfer' : c.kind === row.type
                          )
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.emoji} {c.name}
                            </option>
                          ))}
                      </select>
                      <span className={`preview-amount amount-${row.type}`}>
                        {row.type === 'income' ? '+' : row.type === 'transfer' ? '→' : '-'}
                        {formatAmount(row.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                className="btn primary block"
                disabled={billBusy || pending.length === 0}
                onClick={() => void confirmBillImport()}
              >
                {billBusy ? '处理中…' : pending.length > 0 ? `确认导入 ${pending.length} 笔` : '没有新记录可导入'}
              </button>
            </div>
          )}

          {billSkipped.length > 0 && (
            <details className="howto">
              <summary>已忽略 {billSkipped.length} 条（失败 / 已关闭 / 全额退款）</summary>
              <ul>
                {billSkipped.slice(0, 10).map((item, index) => (
                  <li key={`${item.reason}-${index}`}>
                    {item.reason}：{item.raw.slice(0, 80)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

      {subTab === 'ocr' && (
        <section className="card">
          <label className="upload-zone">
            <input
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              disabled={ocrBusy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleOcrFile(file);
              }}
            />
            <span className="upload-emoji" aria-hidden>📷</span>
            <strong>{ocrBusy ? ocrProgress : '拍照或选择支付截图 / 小票'}</strong>
            <span className="upload-hint">首次识别需联网下载中文模型，请保持网络畅通</span>
          </label>

          {ocrImage && <img className="ocr-preview" src={ocrImage} alt="待识别截图" />}
          {ocrError && <p className="error-text">{ocrError}</p>}

          <label className="field-block">
            识别文本（可手动修正后解析）
            <textarea
              rows={6}
              value={ocrText}
              onChange={(e) => setOcrText(e.target.value)}
              placeholder="也可以直接粘贴截图中的文字…"
            />
          </label>
          <button
            type="button"
            className="btn ghost block"
            disabled={!ocrText.trim() || ocrBusy}
            onClick={() => void draftFromReceipt(ocrText)}
          >
            解析文本
          </button>

          {ocrDraft && (
            <DraftForm
              draft={ocrDraft}
              onChange={setOcrDraft}
              categories={categories}
              accounts={accounts}
              onSave={() => {
                void saveDraft(ocrDraft, 'ocr').then((ok) => {
                  if (ok) setOcrDraft(null);
                });
              }}
            />
          )}
        </section>
      )}

      {subTab === 'sms' && (
        <section className="card">
          <label className="field-block">
            短信 / 支付通知内容
            <textarea
              rows={7}
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              placeholder="例如：您尾号1234卡于12月7日12:30在【美团】消费人民币38.50元…"
            />
          </label>
          <div className="row-actions">
            <button
              type="button"
              className="btn primary"
              disabled={!smsText.trim()}
              onClick={() => void handleParseSms()}
            >
              解析
            </button>
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setSmsText('');
                setSmsDraft(null);
                setSmsError('');
              }}
            >
              清空
            </button>
          </div>
          {smsError && <p className="error-text">{smsError}</p>}
          <p className="hint-text">
            Android Chrome 安装本应用后，可在短信/通知里点「分享 → 轻记账」，文本会自动填入这里。
          </p>

          {smsDraft && (
            <DraftForm
              draft={smsDraft}
              onChange={setSmsDraft}
              categories={categories}
              accounts={accounts}
              onSave={() => {
                void saveDraft(smsDraft, 'sms').then((ok) => {
                  if (ok) setSmsDraft(null);
                });
              }}
            />
          )}
        </section>
      )}
    </div>
  );
}
