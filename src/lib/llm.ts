import type { AiSettings, Category, ParsedTx } from '../types';

export interface AiEnrichResult {
  txs: ParsedTx[];
  aiCount: number;
}

async function chat(settings: AiSettings, messages: Array<{ role: string; content: string }>, timeoutMs = 20000): Promise<string> {
  if (!settings.baseUrl || !settings.apiKey) throw new Error('请先在设置中填写 AI 接口地址与 API Key');
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${settings.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: settings.model,
        temperature: 0,
        messages,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`接口返回 HTTP ${res.status} ${detail.slice(0, 120)}`);
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error('接口未返回内容');
    return String(content);
  } finally {
    window.clearTimeout(timer);
  }
}

export async function testAi(settings: AiSettings): Promise<string> {
  const content = await chat(settings, [
    { role: 'system', content: '你是连通性测试助手，只回复 OK。' },
    { role: 'user', content: 'ping' },
  ], 12000);
  return content.trim().slice(0, 60) || 'OK';
}

async function classifyOne(tx: ParsedTx, categories: Category[], settings: AiSettings): Promise<string | null> {
  const pool = categories.filter((c) =>
    tx.type === 'income' ? c.kind === 'income' : c.kind === 'expense'
  );
  if (pool.length === 0) return null;
  const content = await chat(settings, [
    {
      role: 'system',
      content:
        '你是记账分类助手。根据交易信息，从候选分类中选择最合适的一个。只输出 JSON，格式为 {"categoryId":"分类id"}，不要输出解释或 markdown。',
    },
    {
      role: 'user',
      content: JSON.stringify({
        merchant: tx.merchant,
        note: tx.note ?? '',
        amount: tx.amount,
        direction: tx.type === 'income' ? '收入' : '支出',
        candidates: pool.map((c) => ({ id: c.id, name: c.name })),
      }),
    },
  ], 12000);
  const m = content.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try {
    const parsed = JSON.parse(m[0]) as { categoryId?: string };
    if (parsed.categoryId && pool.some((c) => c.id === parsed.categoryId)) return parsed.categoryId;
  } catch {
    return null;
  }
  return null;
}

/**
 * 对低置信度记录调用 LLM 补充分类。
 * 仅在设置中开启 AI 时生效；单次导入最多处理 max 条，避免意外产生大量请求。
 */
export async function enrichWithAi(
  txs: ParsedTx[],
  categories: Category[],
  settings: AiSettings,
  max = 30
): Promise<AiEnrichResult> {
  if (!settings.enabled || !settings.apiKey) return { txs, aiCount: 0 };

  const targets = txs
    .map((tx, index) => ({ tx, index }))
    .filter(({ tx }) => !tx.duplicate && tx.type !== 'transfer' && tx.confidence < 0.6)
    .slice(0, max);

  if (targets.length === 0) return { txs, aiCount: 0 };

  const results = new Map<number, string>();
  const queue = [...targets];
  const workerCount = Math.min(3, queue.length);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (queue.length > 0) {
        const item = queue.shift();
        if (!item) break;
        try {
          const categoryId = await classifyOne(item.tx, categories, settings);
          if (categoryId) results.set(item.index, categoryId);
        } catch {
          // 单条失败不影响整体导入
        }
      }
    })
  );

  if (results.size === 0) return { txs, aiCount: 0 };

  const next = txs.map((tx, index) => {
    const categoryId = results.get(index);
    if (!categoryId) return tx;
    return { ...tx, categoryId, confidence: 0.85, reason: 'AI 分类' };
  });
  return { txs: next, aiCount: results.size };
}
