export type TxType = 'expense' | 'income' | 'transfer';
export type TxSource = 'manual' | 'bill' | 'sms' | 'ocr';
export type CategoryKind = 'expense' | 'income' | 'transfer';
export type Tab = 'home' | 'add' | 'import' | 'stats' | 'settings';

export interface Category {
  id: string;
  name: string;
  emoji: string;
  color: string;
  kind: CategoryKind;
  builtin?: boolean;
}

export interface Tx {
  id?: number;
  /** 去重指纹：来源 + 时间 + 金额 + 商户 */
  hash: string;
  time: number;
  type: TxType;
  amount: number;
  categoryId: string;
  merchant: string;
  note?: string;
  source: TxSource;
  account?: string;
  raw?: string;
  createdAt: number;
}

export interface MerchantRule {
  id?: number;
  merchant: string;
  categoryId: string;
  hits: number;
  updatedAt: number;
}

export interface Budget {
  id?: number;
  /** YYYY-MM */
  month: string;
  amount: number;
  updatedAt: number;
}

export interface Account {
  id: string;
  name: string;
  builtin?: boolean;
}

export interface AiSettings {
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface ParsedRow {
  time: number;
  type: TxType;
  amount: number;
  merchant: string;
  note?: string;
  /** 账单自带的分类提示，例如支付宝「交易分类」 */
  hint?: string;
  raw: string;
}

export interface ParsedTx extends ParsedRow {
  hash: string;
  categoryId: string;
  confidence: number;
  reason: string;
  duplicate: boolean;
}
