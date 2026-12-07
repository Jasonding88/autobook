import { db } from '../db';
import type { MerchantRule, TxType } from '../types';

interface RuleSet {
  categoryId: string;
  words: string[];
}

const EXPENSE_RULES: RuleSet[] = [
  {
    categoryId: 'food',
    words: ['美团', '饿了么', '麦当劳', '肯德基', '星巴克', '瑞幸', '咖啡', '奶茶', '餐厅', '餐饮', '饭店', '食堂', '外卖', '早餐', '午餐', '晚餐', '火锅', '烧烤', '面包', '蛋糕', '小吃', '酒馆', '酒吧'],
  },
  {
    categoryId: 'transport',
    words: ['滴滴', '高德打车', '出租车', '地铁', '公交', '12306', '铁路', '机票', '航空', '加油', '中石化', '中石油', '停车', '高速', '单车', '哈啰', '青桔', '充电桩', '车费', '打车'],
  },
  {
    categoryId: 'shopping',
    words: ['淘宝', '天猫', '京东', '拼多多', '唯品会', '苏宁', '商城', '商场', '超市', '服饰', '优衣库', '小米', '苹果', '华为', '商店', '旗舰店', '专营店', '网购'],
  },
  {
    categoryId: 'daily',
    words: ['便利店', '全家', '7-11', '罗森', '名创优品', '日用', '洗护', '纸巾', '买菜', '菜市场', '生鲜', '叮咚', '盒马', '永辉', '沃尔玛', '生活超市'],
  },
  {
    categoryId: 'housing',
    words: ['房租', '租金', '物业', '水费', '电费', '燃气', '房贷', '中介费', '装修', '家政', '保洁'],
  },
  {
    categoryId: 'entertainment',
    words: ['电影', '影院', '游戏', 'steam', '视频会员', '爱奇艺', '腾讯视频', '优酷', '网易云', 'qq音乐', 'ktv', '演出', '门票', '网吧', '剧本杀'],
  },
  {
    categoryId: 'medical',
    words: ['医院', '药房', '药店', '诊所', '体检', '挂号', '医疗', '口腔', '牙科', '门诊'],
  },
  {
    categoryId: 'education',
    words: ['学费', '培训', '课程', '书店', '教育', '网课', '考试', '文具', '得到', '极客时间', '图书馆', '教材'],
  },
  {
    categoryId: 'communication',
    words: ['话费', '流量', '宽带', '中国移动', '中国联通', '中国电信', '手机充值'],
  },
  {
    categoryId: 'travel',
    words: ['酒店', '民宿', '携程', '去哪儿', '飞猪', '旅行', '旅游', '景区', '度假', '宾馆', '青旅'],
  },
  {
    categoryId: 'social',
    words: ['红包', '礼金', '份子钱', '人情', '礼物', '转账给'],
  },
];

const INCOME_RULES: RuleSet[] = [
  { categoryId: 'salary', words: ['工资', '薪资', '代发', '薪酬'] },
  { categoryId: 'bonus', words: ['奖金', '奖励', '提成', '分红'] },
  { categoryId: 'refund', words: ['退款', '退货', '报销'] },
];

const HINTS: Array<{ test: RegExp; categoryId: string }> = [
  { test: /餐饮|美食|外卖/, categoryId: 'food' },
  { test: /交通|出行|打车|公交/, categoryId: 'transport' },
  { test: /服饰|购物|电商|数码|百货/, categoryId: 'shopping' },
  { test: /日用|生活服务|超市|便利店/, categoryId: 'daily' },
  { test: /住房|物业|房租|水电/, categoryId: 'housing' },
  { test: /娱乐|休闲|文化|影视|游戏/, categoryId: 'entertainment' },
  { test: /医疗|健康|药店/, categoryId: 'medical' },
  { test: /教育|培训|学习/, categoryId: 'education' },
  { test: /通讯|话费|充值|缴费/, categoryId: 'communication' },
  { test: /旅行|旅游|酒店|机票/, categoryId: 'travel' },
  { test: /转账|红包|人情/, categoryId: 'social' },
  { test: /退款|退货/, categoryId: 'refund' },
  { test: /工资|薪酬/, categoryId: 'salary' },
  { test: /奖金|奖励/, categoryId: 'bonus' },
];

const INCOME_IDS = new Set(['salary', 'bonus', 'refund', 'other_income']);

export interface ClassifyInput {
  merchant?: string;
  note?: string;
  hint?: string;
  type?: TxType;
}

export interface ClassifyResult {
  categoryId: string;
  confidence: number;
  reason: string;
}

function matchWords(text: string, rules: RuleSet[]): { categoryId: string; word: string } | null {
  const lower = text.toLowerCase();
  let best: { categoryId: string; word: string } | null = null;
  for (const rule of rules) {
    for (const word of rule.words) {
      if (lower.includes(word.toLowerCase()) && (!best || word.length > best.word.length)) {
        best = { categoryId: rule.categoryId, word };
      }
    }
  }
  return best;
}

export function classifySync(input: ClassifyInput, rules: MerchantRule[]): ClassifyResult {
  const merchant = (input.merchant ?? '').trim();
  const type: TxType = input.type ?? 'expense';

  // 1. 商户记忆优先（用户修正过的分类）
  if (merchant && merchant !== '未知商户') {
    const exact = rules.find((r) => r.merchant === merchant);
    const fuzzy = exact
      ? undefined
      : rules
          .filter((r) => r.merchant.length >= 2 && (merchant.includes(r.merchant) || r.merchant.includes(merchant)))
          .sort((a, b) => b.merchant.length - a.merchant.length)[0];
    const hit = exact ?? fuzzy;
    if (hit) {
      return { categoryId: hit.categoryId, confidence: exact ? 0.99 : 0.9, reason: '商户记忆' };
    }
  }

  if (type === 'transfer') return { categoryId: 'transfer', confidence: 0.95, reason: '转账' };

  // 2. 账单自带的分类提示
  if (input.hint) {
    for (const hint of HINTS) {
      if (!hint.test.test(input.hint)) continue;
      const hintIsIncome = INCOME_IDS.has(hint.categoryId);
      if (type === 'income' ? !hintIsIncome : hintIsIncome) continue;
      return { categoryId: hint.categoryId, confidence: 0.75, reason: '账单分类' };
    }
  }

  const text = `${merchant} ${input.note ?? ''}`;
  const pool = type === 'income' ? INCOME_RULES : EXPENSE_RULES;

  // 3. 关键词规则
  const matched = matchWords(text, pool);
  if (matched) {
    return { categoryId: matched.categoryId, confidence: 0.7, reason: `关键词「${matched.word}」` };
  }

  // 4. 兜底
  return type === 'income'
    ? { categoryId: 'other_income', confidence: 0.3, reason: '默认分类' }
    : { categoryId: 'other', confidence: 0.3, reason: '默认分类' };
}

export async function classify(input: ClassifyInput, cachedRules?: MerchantRule[]): Promise<ClassifyResult> {
  const rules = cachedRules ?? (await db.rules.toArray());
  return classifySync(input, rules);
}
