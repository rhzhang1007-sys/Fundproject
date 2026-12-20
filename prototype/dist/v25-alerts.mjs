// High-signal turning-point & major event detector with strict portfolio-weighted thresholds.
// Numbers and exposure shares are computed strictly from disclosed holdings; AI only interprets sourced text.

const ROUTINE_NOISE = /年度股东大会|临时股东会(?:通知|法律意见书|会议资料|决议公告)|独立董事|董事会(?:秘书|授权|决议公告)|监事会决议公告|续聘会计师事务所|内部审计|信息披露事务|委托理财|持续督导|债券付息|兑付兑息|互动易|业绩说明会|工作制度|工作细则|管理办法|核查意见|法律意见|进展公告|实施进展|实施完毕|结果公告|股权激励|限制性股票|可转债转股|日常关联交易|对外担保额度|续租|参股公司|子公司(?:担保|增资|设立)/;

const HIGH_RULES = [
  {
    category: 'governance',
    level: 'high',
    label: '重大变故',
    reason: '监管立案、行政处罚、退市风险、重大诉讼、实控人变更或停牌',
    pattern: /立案调查|中国证监会立案|行政处罚(?:决定|事先告知)|重大违法|退市风险|终止上市|暂停上市|实施(?:退市|其他)风险警示|(?:\*ST|ST)风险|重大诉讼|重大仲裁|财务造假|前期(?:重大)?会计差错更正|违规担保|实控人变更|实际控制人(?:发生)?变更|控股股东变更|控制权变更|重大事项停牌|股票停牌|基金清盘|触发清盘|终止基金合同/
  },
  {
    category: 'manager',
    level: 'high',
    label: '人事变动',
    reason: '基金经理或公司核心管理层发生变更',
    pattern: /基金经理(?:变更|离任|解聘)|董事长(?:辞职|离任|变更|被查|留置)|总经理(?:辞职|离任|变更)|总裁(?:辞职|离任)/
  },
  {
    category: 'earnings',
    level: 'high',
    label: '业绩转折',
    reason: '业绩预告/快报出现大幅波动、盈亏转折或大额资产减值',
    pattern: /业绩预告|业绩快报|业绩修正|预计(?:亏损|首亏|续亏|扭亏|大幅下降|同比下降|预亏|预减|暴增|倍增)|净利润(?:同比)?(?:下降|下滑|亏损|暴跌|预亏|预减|预增\s*\d{2,3}%)|大额(?:资产|商誉|信用)?减值|计提(?:大额)?减值/
  }
];

const MEDIUM_RULES = [
  {
    category: 'anomaly',
    level: 'medium',
    label: '监管与异动',
    reason: '交易异常波动、风险提示或交易所监管问询',
    pattern: /交易异常波动|严重异常波动|股票交易风险提示|监管函|警示函|关注函|问询函|通报批评|公开谴责/
  },
  {
    category: 'capital',
    level: 'medium',
    label: '资本重组',
    reason: '筹划重大资产重组、要约收购、大额回购或基金暂停申购',
    pattern: /重大资产重组|筹划(?:重大|发行股份购买|控制权|重组)|要约收购|控股股东(?:拟)?(?:大幅)?减持|暂停(?:大额)?申购|降低(?:管理|托管)?费率/
  },
  {
    category: 'policy',
    level: 'medium',
    label: '政策转折',
    reason: '出口管制、关税、集采、反垄断或重大行业监管变化',
    pattern: /出口管制|加征关税|关税(?:调整|反制)|制裁清单|实体清单|国家集采|集中带量采购|反垄断(?:调查|处罚)|行业监管(?:新规|细则)|补贴(?:退坡|取消)/
  }
];

export const ALERT_THRESHOLDS = {
  defaultDays: 7,
  fallbackDays: 14,
  minHighExposurePct: 0.30,
  minMediumExposurePct: 0.80,
  topRankBypassHigh: 25
};

export function classifyEventAlert(event) {
  const title = String(event?.title || '').trim();
  const summary = String(event?.summary || '').trim();
  if (!title) return { level: null, category: null, label: null, reason: null };

  // High-severity triggers take precedence even if the title has procedural words.
  for (const rule of HIGH_RULES) {
    if (rule.pattern.test(title)) {
      return { level: rule.level, category: rule.category, label: rule.label, reason: rule.reason };
    }
  }
  if (ROUTINE_NOISE.test(title)) {
    return { level: null, category: null, label: null, reason: null };
  }
  for (const rule of MEDIUM_RULES) {
    if (rule.pattern.test(title)) {
      return { level: rule.level, category: rule.category, label: rule.label, reason: rule.reason };
    }
  }
  // Summary-only matches only promote policy/earnings high-signal news (not routine filings).
  if (summary && event?.kind !== '公告') {
    for (const rule of [...HIGH_RULES, ...MEDIUM_RULES]) {
      if (rule.pattern.test(summary)) {
        return { level: 'medium', category: rule.category, label: rule.label, reason: rule.reason };
      }
    }
  }
  return { level: null, category: null, label: null, reason: null };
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

export function portfolioAlerts(
  events,
  model,
  now,
  {
    days = ALERT_THRESHOLDS.defaultDays,
    fallbackDays = ALERT_THRESHOLDS.fallbackDays,
    minHighExposurePct = ALERT_THRESHOLDS.minHighExposurePct,
    minMediumExposurePct = ALERT_THRESHOLDS.minMediumExposurePct,
    readIds = null
  } = {}
) {
  const funds = model?.funds || [];
  const companies = model?.companies || [];
  const fundByCode = new Map(funds.map(f => [f.code, f]));
  const companyByCode = new Map(companies.map(c => [c.code, c]));
  const topCompanyCodes = new Set(companies.slice(0, ALERT_THRESHOLDS.topRankBypassHigh).map(c => c.code));
  const endDay = String(now || '').slice(0, 10);
  const readSet = readIds instanceof Set ? readIds : new Set(Array.isArray(readIds) ? readIds : []);

  if (!funds.length || !Array.isArray(events) || !events.length) {
    return {
      items: [],
      byObject: new Map(),
      summary: { highCount: 0, mediumCount: 0, totalCount: 0, unreadCount: 0, unreadHighCount: 0, totalExposurePct: 0, unreadExposurePct: 0, windowDays: days }
    };
  }

  const rank = { high: 2, medium: 1 };

  const collectForWindow = windowDays => {
    const raw = [];
    const seenEvent = new Set();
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
          matchedFunds.set(f.id, { id: f.id, code: f.code, name: f.name, share: f.share, direct: true });
        } else if (ent.kind !== 'fund' && ent.kind !== 'market' && companyByCode.has(code)) {
          const c = companyByCode.get(code);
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

      // Exposure threshold gate so tiny peripheral ETF components don't spam the radar.
      if (!directFunds.length) {
        const inTop = [...matchedStocks.values()].some(c => topCompanyCodes.has(c.code));
        const unknownOnly = exposurePct === null;
        if (cls.level === 'high') {
          if (!unknownOnly && exposurePct < minHighExposurePct && !inTop) continue;
        } else {
          if (!unknownOnly && exposurePct < minMediumExposurePct) continue;
          if (unknownOnly && !inTop) continue;
        }
      }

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
        category: cls.category,
        label: cls.label,
        reason: cls.reason,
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
      ((b.exposurePct ?? -1) - (a.exposurePct ?? -1)) ||
      String(b.event.date || '').localeCompare(String(a.event.date || '')) ||
      String(a.id).localeCompare(String(b.id))
    );

    // Deduplicate per primary object (keep the single most severe/recent alert per company or fund, tracking count).
    const dedup = new Map();
    for (const item of raw) {
      const key = item.primaryObjectId || item.id;
      const existing = dedup.get(key);
      if (!existing) {
        dedup.set(key, { ...item, relatedIds: [item.id] });
      } else {
        existing.relatedCount += 1;
        existing.relatedIds.push(item.id);
        // Only mark the grouped alert as read if ALL underlying events in this object's group are read.
        existing.read = existing.read && item.read;
      }
    }
    return [...dedup.values()];
  };

  let windowDays = days;
  let items = collectForWindow(days);
  if (!items.length && fallbackDays > days) {
    windowDays = fallbackDays;
    items = collectForWindow(fallbackDays);
  }

  // Sort unread before read for radar display while keeping severity/exposure ordering within each group.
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
    summary: {
      highCount: items.filter(x => x.level === 'high').length,
      mediumCount: items.filter(x => x.level === 'medium').length,
      totalCount: items.length,
      unreadCount: unreadItems.length,
      unreadHighCount: unreadItems.filter(x => x.level === 'high').length,
      totalExposurePct,
      unreadExposurePct,
      windowDays
    }
  };
}
