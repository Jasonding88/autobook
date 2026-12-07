import type { Account, Category } from './types';

export const BUILTIN_CATEGORIES: Category[] = [
  { id: 'food', name: '餐饮', emoji: '🍜', color: '#f59f00', kind: 'expense', builtin: true },
  { id: 'transport', name: '交通', emoji: '🚌', color: '#4dabf7', kind: 'expense', builtin: true },
  { id: 'shopping', name: '购物', emoji: '🛍️', color: '#f06595', kind: 'expense', builtin: true },
  { id: 'daily', name: '日用', emoji: '🧴', color: '#20c997', kind: 'expense', builtin: true },
  { id: 'housing', name: '居住', emoji: '🏠', color: '#845ef7', kind: 'expense', builtin: true },
  { id: 'entertainment', name: '娱乐', emoji: '🎬', color: '#ff6b6b', kind: 'expense', builtin: true },
  { id: 'medical', name: '医疗', emoji: '💊', color: '#22b8cf', kind: 'expense', builtin: true },
  { id: 'education', name: '教育', emoji: '📚', color: '#5c7cfa', kind: 'expense', builtin: true },
  { id: 'communication', name: '通讯', emoji: '📱', color: '#94d82d', kind: 'expense', builtin: true },
  { id: 'travel', name: '旅行', emoji: '✈️', color: '#38d9a9', kind: 'expense', builtin: true },
  { id: 'social', name: '人情', emoji: '🧧', color: '#e64980', kind: 'expense', builtin: true },
  { id: 'other', name: '其他', emoji: '🧾', color: '#adb5bd', kind: 'expense', builtin: true },
  { id: 'salary', name: '工资', emoji: '💰', color: '#2f9e44', kind: 'income', builtin: true },
  { id: 'bonus', name: '奖金', emoji: '🎉', color: '#f59f00', kind: 'income', builtin: true },
  { id: 'refund', name: '退款', emoji: '↩️', color: '#20c997', kind: 'income', builtin: true },
  { id: 'other_income', name: '其他收入', emoji: '💵', color: '#82c91e', kind: 'income', builtin: true },
  { id: 'transfer', name: '转账', emoji: '🔁', color: '#868e96', kind: 'transfer', builtin: true },
];

export const BUILTIN_ACCOUNTS: Account[] = [
  { id: 'alipay', name: '支付宝', builtin: true },
  { id: 'wechat', name: '微信', builtin: true },
  { id: 'bank', name: '银行卡', builtin: true },
  { id: 'cash', name: '现金', builtin: true },
];

export const CATEGORY_COLORS = [
  '#f59f00', '#4dabf7', '#f06595', '#20c997', '#845ef7', '#ff6b6b',
  '#22b8cf', '#5c7cfa', '#94d82d', '#38d9a9', '#e64980', '#adb5bd',
];

export const DEFAULT_AI = {
  enabled: false,
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
};
