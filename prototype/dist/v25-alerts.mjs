// Dual-engine turning-point & major event detector:
// 1) Prefers verified daily LLM semantic tags (`event.turningPoint`, produced in GitHub Actions)
// 2) Falls back to protagonist-aware deterministic rules with calibrated ETF exposure thresholds
// Numbers and exposure shares are always computed strictly from disclosed holdings.

export const DIRECTION_META = {
  negative: { label: '偏利空', short: '利空' },
  positive: { label: '偏利好', short: '利好' },
  neutral: { label: '中性观察', short: '中性' }
};

export function directionLabel(direction) {
  return DIRECTION_META[direction]?.label || '中性观察';
}

const ROUTINE_NOISE = /年度股东大会|临时股东会(?:通知|法律意见书|会议资料|决议公告)|独立董事(?:候选人|提名人|述职|声明)?|董事会(?:秘书|授权|决议公告|提名委员会|审计委员会|薪酬)|监事会决议公告|续聘会计师事务所|内部审计|信息披露事务|委托理财|闲置(?:自有|募集)?资金.*(?:现金管理|理财)|持续督导|债券付息|兑付兑息|互动易|业绩说明会|工作制度|工作细则|管理办法|核查意见|法律意见|进展公告|实施进展|实施完毕|结果公告|股权激励|限制性股票|可转债转股|日常关联交易|对外担保额度|续租|参股公司|子公司(?:担保|增资|设立)|证券变动月报表|股份解除质押及质押|港股午评|午评|早评|收评/;

const POSITIVE_HINTS = /预增|扭亏|暴增|倍增|上修|增持|举牌|回购|降低(?:管理|托管)?费率|获批|中标|重大合同|增资至|扩产|产能落地|唱多|猛增|涨停|涨超1\d%|拉升/;
const NEGATIVE_HINTS = /立案|处罚|退市|终止上市|暂停上市|\*ST|ST风险|重大诉讼|重大仲裁|财务造假|会计差错|违规担保|清盘|辞职|离任|解聘|被查|留置|亏损|首亏|续亏|预亏|预减|下滑|下降|暴跌|大跌|减值|警示函|监管函|问询函|关注函|通报批评|公开谴责|减持|出口管制|加征关税|制裁|实体清单|反垄断|补贴(?:退坡|取消)|跌停|逼近跌停|下挫|停产|召回/;

const HIGH_RULES = [
  {
    category: 'governance',
    level: 'high',
    label: '重大变故',
    defaultDirection: 'negative',
    reason: '涉及监管立案、处罚、退市风险、重大诉讼、实控人变更或基金清盘',
    impact: '可能直接改变公司或基金基本面，建议优先核查原文与持仓占比',
    pattern: /立案调查|中国证监会立案|行政处罚(?:决定|事先告知)|重大违法|退市风险|终止上市|暂停上市|实施(?:退市|其他)风险警示|(?:\*ST|ST)风险|重大诉讼|重大仲裁|财务造假|前期(?:重大)?会计差错更正|违规担保|实控人变更|实际控制人(?:发生)?变更|控股股东变更|控制权变更|重大事项停牌|股票停牌|基金清盘|触发清盘|终止基金合同/
  },
  {
    category: 'manager',
    level: 'high',
    label: '人事变动',
    defaultDirection: 'neutral',
    reason: '基金经理或公司核心管理层发生变更',
    impact: '关注新任管理层背景与原有投资/经营策略的延续性',
    pattern: /基金经理(?:变更|离任|解聘)|董事长(?:辞职|离任|变更|被查|留置)|总经理(?:辞职|离任|变更)|总裁(?:辞职|离任)/
  },
  {
    category: 'earnings',
    level: 'high',
    label: '业绩转折',
    defaultDirection: 'neutral',
    reason: '业绩预告/快报出现显著盈亏变化、盈利修正或大额减值',
    impact: '核对业绩变动主因及正式定期报告兑现情况',
    pattern: /业绩预告|业绩快报|业绩修正|预计(?:亏损|首亏|续亏|扭亏|大幅下降|同比下降|预亏|预减|预增|暴增|倍增)|净利润(?:同比)?(?:下降|下滑|亏损|暴跌|预亏|预减|预增\s*\d{2,3}%)|大额(?:资产|商誉|信用)?减值|计提(?:大额)?减值/
  }
];

const MEDIUM_RULES = [
  {
    category: 'anomaly',
    level: 'medium',
    label: '市场异动',
    defaultDirection: 'neutral',
    reason: '出现股票交易异常波动、涨跌停剧烈波动或交易所监管问询',
    impact: '短期价格波动加剧，关注交易所问询回复与资金面变化',
    pattern: /交易异常波动|严重异常波动|股票交易风险提示|监管函|警示函|关注函|问询函|通报批评|公开谴责|逼近跌停|(?<!未)跌停|(?<!未)涨停|涨超1[0-9]%|跌超1[0-9]%/
  },
  {
    category: 'capital',
    level: 'medium',
    label: '股权与资本',
    defaultDirection: 'neutral',
    reason: '涉及重大资产重组、举牌/5%以上权益变动、大额增减持、增资或基金申购/费率调整',
    impact: '跟踪股权结构、资金流向或基金费率与申购限制变化',
    pattern: /重大资产重组|筹划(?:重大|发行股份购买|控制权|重组)|要约收购|举牌|持股5%以上股东权益变动|大笔增持|控股股东(?:拟)?(?:大幅)?减持|增持\d[\d.]*万股|增资至\d|暂停(?:大额)?申购|降低(?:管理|托管)?费率/
  },
  {
    category: 'policy',
    level: 'medium',
    label: '政策转折',
    defaultDirection: 'negative',
    reason: '出口管制、关税、集采、反垄断或重大行业监管变化',
    impact: '评估政策对公司海外收入、定价权或行业景气度的持续影响',
    pattern: /出口管制|加征关税|关税(?:调整|反制)|制裁清单|实体清单|国家集采|集中带量采购|反垄断(?:调查|处罚)|行业监管(?:新规|细则)|补贴(?:退坡|取消)/
  },
  {
    category: 'industry',
    level: 'medium',
    label: '产业催化',
    defaultDirection: 'positive',
    reason: '涉及重大合同中标、核心产品获批、大额资本支出或机构一致预期转向',
    impact: '关注订单落地节奏与行业景气度是否持续验证',
    pattern: /重大合同|大额中标|中标金额|获批上市|临床(?:试验)?(?:获批|成功)|资本支出(?:料)?猛增|唱多中国/
  }
];

export const ALERT_THRESHOLDS = {
  defaultDays: 14,
  fallbackDays: 30,
  minDesiredCount: 3,
  minHighExposurePct: 0.20,
  minMediumExposurePct: 0.35,
  topRankBypassHigh: 30,
  topRankBypassMedium: 20
};

function inferDirection(text, defaultDirection = 'neutral') {
  const hasNeg = NEGATIVE_HINTS.test(text);
  const hasPos = POSITIVE_HINTS.test(text);
  if (hasNeg && !hasPos) return 'negative';
  if (hasPos && !hasNeg) return 'positive';
  if (hasNeg && hasPos) return defaultDirection !== 'neutral' ? defaultDirection : 'negative';
  return defaultDirection;
}

export function classifyEventAlert(event) {
  const empty = {
    level: null, direction: null, directionLabel: null, category: null,
    label: null, reason: null, impact: '', subject: '', sourceTag: null, aiTagged: false, dismissedByAI: false
  };
  if (!event || typeof event !== 'object') return empty;

  // Priority 1: Verified LLM semantic tag persisted by daily GitHub Actions batch.
  const tp = event.turningPoint;
  if (tp && typeof tp === 'object') {
    if (tp.level === 'none') {
      return { ...empty, dismissedByAI: true };
    }
    if (tp.level === 'high' || tp.level === 'medium') {
      const dir = DIRECTION_META[tp.direction] ? tp.direction : 'neutral';
      return {
        level: tp.level,
        direction: dir,
        directionLabel: directionLabel(dir),
        category: tp.category || 'other',
        label: tp.label || '重大转折',
        reason: tp.summary || '',
        impact: tp.impact || '',
        subject: tp.subject || '',
        sourceTag: 'AI 语义识别',
        aiTagged: true,
        dismissedByAI: false
      };
    }
  }

  // Priority 2: Calibrated deterministic rule engine.
  const title = String(event.title || '').trim();
  const summary = String(event.summary || '').trim();
  if (!title) return empty;

  const pack = (rule, text) => {
    const dir = inferDirection(text, rule.defaultDirection);
    return {
      level: rule.level,
      direction: dir,
      directionLabel: directionLabel(dir),
      category: rule.category,
      label: rule.label,
      reason: rule.reason,
      impact: rule.impact || '',
      subject: '',
      sourceTag: '规则筛查',
      aiTagged: false,
      dismissedByAI: false
    };
  };

  for (const rule of HIGH_RULES) {
    if (rule.pattern.test(title)) return pack(rule, title);
  }
  if (ROUTINE_NOISE.test(title)) return empty;
  for (const rule of MEDIUM_RULES) {
    if (rule.pattern.test(title)) return pack(rule, title);
  }
  if (summary && event.kind !== '公告') {
    const snippet = summary.slice(0, 220);
    for (const rule of [...HIGH_RULES, ...MEDIUM_RULES]) {
      if (rule.pattern.test(snippet)) {
        const res = pack(rule, title + ' ' + snippet);
        res.level = 'medium';
        return res;
      }
    }
  }
  return empty;
}

function daysBetween(dayA, dayB) {
  const a = Date.parse(String(dayA).slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(String(dayB).slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(a) || !Number.isFinite(b)) return Infinity;
  return Math.round((a - b) / 86400000);
}

function eventEntities(event) {
  if (Array.isArray(event?.entities) && event.entities.length) return event.entities;
  const codes = Array.isArray(event?.entityCodes) && event.entityCodes.length
    ? event.entityCodes
    : event?.entityCode ? [event.entityCode] : [];
  return codes.map(code => ({ code: String(code), kind: null, name: event?.entityName || '' }));
}

function normalizeName(s) {
  return String(s || '').replace(/\s+/g, '').toLowerCase();
}

function nameMatches(a, b) {
  const na = normalizeName(a), nb = normalizeName(b);
  if (!na || !nb) return false;
  return na === nb || (na.length >= 2 && nb.includes(na)) || (nb.length >= 2 && na.includes(nb));
}

/**
 * Prevent incidental-mention false positives (e.g. an article titled "阿莱德：拟收购..."
 * that casually mentions peer "中航光电" in body text must not trigger a turning-point alert on 中航光电).
 */
export function isPrimaryEntityForEvent(event, ent, cls, targetObj = null) {
  const name = targetObj?.name || ent?.name || '';
  const code = String(ent?.code || targetObj?.code || '');
  const title = String(event?.title || '');

  // If LLM explicitly identified the true protagonist subject, trust it.
  if (cls?.aiTagged && cls.subject) {
    return nameMatches(name, cls.subject) || (code && cls.subject.includes(code));
  }

  // Official exchange/fund filings with an explicit issuer security code are always primary.
  const entities = eventEntities(event);
  if (event?.kind === '公告') {
    if (ent?.basis === 'source-security-code') return true;
    const hasExplicitIssuer = entities.some(x => x.basis === 'source-security-code');
    if (hasExplicitIssuer) {
      return nameMatches(name, title) || (code && title.includes(code));
    }
    return true;
  }

  // Fast-news / articles: require protagonist presence in title (avoid body-only incidental mentions).
  if (name && nameMatches(name, title)) return true;
  if (code && title.includes(code)) return true;

  // If title has an explicit "CompanyName：" lead-in for another company, reject non-matching entities.
  const lead = title.match(/^([\u4e00-\u9fffA-Za-z0-9·]{2,12})[:：]/);
  if (lead && !nameMatches(name, lead[1])) return false;

  // Allow single-entity explicit-code news when title is a sector/policy headline without a competing company prefix.
  const stockOrFundEntities = entities.filter(x => x.kind === 'stock' || x.kind === 'fund');
  if (stockOrFundEntities.length === 1 && ent?.basis === 'source-security-code') {
    return cls?.category === 'policy' || cls?.category === 'industry';
  }
  return false;
}

export function portfolioAlerts(
  events,
  model,
  now,
  {
    days = ALERT_THRESHOLDS.defaultDays,
    fallbackDays = ALERT_THRESHOLDS.fallbackDays,
    minDesiredCount = ALERT_THRESHOLDS.minDesiredCount,
    minHighExposurePct = ALERT_THRESHOLDS.minHighExposurePct,
    minMediumExposurePct = ALERT_THRESHOLDS.minMediumExposurePct,
    readIds = null
  } = {}
) {
  const funds = model?.funds || [];
  const companies = model?.companies || [];
  const fundByCode = new Map(funds.map(f => [f.code, f]));
  const companyByCode = new Map(companies.map(c => [c.code, c]));
  const topHighCodes = new Set(companies.slice(0, ALERT_THRESHOLDS.topRankBypassHigh).map(c => c.code));
  const topMediumCodes = new Set(companies.slice(0, ALERT_THRESHOLDS.topRankBypassMedium).map(c => c.code));
  const endDay = String(now || '').slice(0, 10);
  const readSet = readIds instanceof Set ? readIds : new Set(Array.isArray(readIds) ? readIds : []);

  if (!funds.length || !Array.isArray(events) || !events.length) {
    return {
      items: [],
      byObject: new Map(),
      eventIds: new Set(),
      summary: {
        highCount: 0, mediumCount: 0, totalCount: 0,
        unreadCount: 0, unreadHighCount: 0,
        negativeCount: 0, positiveCount: 0, neutralCount: 0, aiTaggedCount: 0,
        totalExposurePct: 0, unreadExposurePct: 0, windowDays: days
      }
    };
  }

  const rank = { high: 2, medium: 1 };
  const dirRank = { negative: 3, neutral: 2, positive: 1 };

  const collectForWindow = windowDays => {
    const raw = [];
    const seenEvent = new Set();
    const matchedEventIds = new Set();

    for (const ev of events) {
      if (!ev?.id || seenEvent.has(ev.id)) continue;
      const age = daysBetween(endDay, ev.date);
      if (age < 0 || age >= windowDays) continue;

      const cls = classifyEventAlert(ev);
      if (!cls.level) continue;

      const matchedFunds = new Map();
      const matchedStocks = new Map();
      for (const ent of eventEntities(ev)) {
        const code = String(ent.code || '');
        if (!code) continue;
        if (ent.kind === 'fund' && fundByCode.has(code)) {
          const f = fundByCode.get(code);
          if (!isPrimaryEntityForEvent(ev, ent, cls, f)) continue;
          matchedFunds.set(f.id, { id: f.id, code: f.code, name: f.name, share: f.share, direct: true });
        } else if (ent.kind !== 'fund' && ent.kind !== 'market' && companyByCode.has(code)) {
          const c = companyByCode.get(code);
          if (!isPrimaryEntityForEvent(ev, ent, cls, c)) continue;
          matchedStocks.set(c.id, c);
          for (const p of c.paths || []) {
            const f = fundByCode.get(p.code);
            if (f && !matchedFunds.has(f.id)) {
              matchedFunds.set(f.id, { id: f.id, code: f.code, name: f.name, share: f.share, weight: p.weight, direct: false });
            }
          }
        }
      }

      if (!matchedFunds.size && !matchedStocks.size) continue;
      seenEvent.add(ev.id);

      const directFunds = [...matchedFunds.values()].filter(x => x.direct);
      let exposurePct = null;
      if (directFunds.length) {
        exposurePct = directFunds.reduce((s, f) => s + (Number.isFinite(f.share) ? f.share : 0), 0);
      } else if (matchedStocks.size) {
        const known = [...matchedStocks.values()].filter(c => Number.isFinite(c.share));
        if (known.length) exposurePct = known.reduce((s, c) => s + c.share, 0);
      }

      // Calibrated exposure threshold gate for diversified portfolios.
      if (!directFunds.length) {
        const inTopHigh = [...matchedStocks.values()].some(c => topHighCodes.has(c.code));
        const inTopMedium = [...matchedStocks.values()].some(c => topMediumCodes.has(c.code));
        const unknownOnly = exposurePct === null;
        if (cls.level === 'high') {
          if (!unknownOnly && exposurePct < minHighExposurePct && !inTopHigh) continue;
        } else {
          if (!unknownOnly && exposurePct < minMediumExposurePct && !inTopMedium) continue;
          if (unknownOnly && !inTopMedium) continue;
        }
      }

      matchedEventIds.add(ev.id);

      const primaryStock = matchedStocks.size
        ? [...matchedStocks.values()].sort((a, b) => (b.share ?? -1) - (a.share ?? -1))[0]
        : null;
      const primaryFund = directFunds.length
        ? directFunds.sort((a, b) => (b.share ?? -1) - (a.share ?? -1))[0]
        : null;
      const primaryObject = primaryStock || primaryFund;
      const subjectKind = primaryStock ? 'stock' : 'fund';

      raw.push({
        id: ev.id,
        event: ev,
        level: cls.level,
        direction: cls.direction,
        directionLabel: cls.directionLabel,
        category: cls.category,
        label: cls.label,
        reason: cls.reason,
        impact: cls.impact,
        sourceTag: cls.sourceTag,
        aiTagged: cls.aiTagged,
        exposurePct,
        matchedFunds: [...matchedFunds.values()],
        matchedStocks: [...matchedStocks.values()],
        primaryObjectId: primaryObject?.id || '',
        primaryObjectName: primaryObject?.name || '',
        primaryObjectCode: primaryObject?.code || '',
        subjectKind,
        read: readSet.has(ev.id),
        relatedCount: 1
      });
    }

    raw.sort((a, b) =>
      (rank[b.level] - rank[a.level]) ||
      (Number(b.aiTagged) - Number(a.aiTagged)) ||
      ((b.exposurePct ?? -1) - (a.exposurePct ?? -1)) ||
      (dirRank[b.direction] - dirRank[a.direction]) ||
      String(b.event.date || '').localeCompare(String(a.event.date || '')) ||
      String(a.id).localeCompare(String(b.id))
    );

    // Deduplicate per primary object (keep highest-priority alert per company or fund).
    const dedup = new Map();
    for (const item of raw) {
      const key = item.primaryObjectId || item.id;
      const existing = dedup.get(key);
      if (!existing) {
        dedup.set(key, { ...item, relatedIds: [item.id] });
      } else {
        existing.relatedCount += 1;
        existing.relatedIds.push(item.id);
        existing.read = existing.read && item.read;
      }
    }
    return { items: [...dedup.values()], eventIds: matchedEventIds };
  };

  let windowDays = days;
  let collected = collectForWindow(days);
  if (collected.items.length < minDesiredCount && fallbackDays > days) {
    const wider = collectForWindow(fallbackDays);
    if (wider.items.length > collected.items.length) {
      windowDays = fallbackDays;
      collected = wider;
    }
  }
  const items = collected.items;

  // Sort unread before read while preserving severity & exposure order within each group.
  items.sort((a, b) =>
    (Number(a.read) - Number(b.read)) ||
    (rank[b.level] - rank[a.level]) ||
    ((b.exposurePct ?? -1) - (a.exposurePct ?? -1)) ||
    String(b.event.date || '').localeCompare(String(a.event.date || ''))
  );

  const byObject = new Map();
  const recordObject = (oid, alert) => {
    const prev = byObject.get(oid);
    if (!prev || (!alert.read && prev.read) || (alert.read === prev.read && rank[alert.level] > rank[prev.level])) {
      byObject.set(oid, alert);
    }
  };

  const coveredStockShares = new Map();
  const coveredDirectFundShares = new Map();
  const unreadStockShares = new Map();
  const unreadDirectFundShares = new Map();

  for (const item of items) {
    for (const s of item.matchedStocks) {
      recordObject(s.id, item);
      if (Number.isFinite(s.share)) {
        coveredStockShares.set(s.id, s.share);
        if (!item.read) unreadStockShares.set(s.id, s.share);
      }
    }
    for (const f of item.matchedFunds) {
      if (f.direct) {
        recordObject(f.id, item);
        if (Number.isFinite(f.share)) {
          coveredDirectFundShares.set(f.id, f.share);
          if (!item.read) unreadDirectFundShares.set(f.id, f.share);
        }
      } else if (!byObject.has(f.id)) {
        recordObject(f.id, { ...item, indirect: true });
      }
    }
  }

  const sumMap = m => [...m.values()].reduce((s, v) => s + v, 0);
  const totalExposurePct = Math.min(100, sumMap(coveredDirectFundShares) + sumMap(coveredStockShares));
  const unreadExposurePct = Math.min(100, sumMap(unreadDirectFundShares) + sumMap(unreadStockShares));
  const unreadItems = items.filter(x => !x.read);

  return {
    items,
    byObject,
    eventIds: collected.eventIds,
    summary: {
      highCount: items.filter(x => x.level === 'high').length,
      mediumCount: items.filter(x => x.level === 'medium').length,
      totalCount: items.length,
      unreadCount: unreadItems.length,
      unreadHighCount: unreadItems.filter(x => x.level === 'high').length,
      negativeCount: items.filter(x => x.direction === 'negative').length,
      positiveCount: items.filter(x => x.direction === 'positive').length,
      neutralCount: items.filter(x => x.direction === 'neutral').length,
      aiTaggedCount: items.filter(x => x.aiTagged).length,
      totalExposurePct,
      unreadExposurePct,
      windowDays
    }
  };
}
