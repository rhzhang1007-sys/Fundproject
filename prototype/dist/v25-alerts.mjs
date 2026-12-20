// Deterministic turning-point & major event detector with portfolio-weighted exposure.
// Numbers and exposure shares are computed strictly from disclosed holdings; AI only interprets sourced text.

const ROUTINE_NOISE = /年度股东大会|临时股东会(?:通知|法律意见书|会议资料|决议公告)|独立董事(?:年报工作制度|专门会议|述职报告)|董事会(?:秘书工作细则|授权经理层|决议公告)|监事会决议公告|续聘会计师事务所|内部审计管理办法|信息披露事务管理制度|委托理财的核查意见|持续督导|债券付息|兑付兑息|互动易平台/;

const RULES = [
  {
    category: 'governance',
    level: 'high',
    label: '重大变故',
    reason: '涉及监管立案、处罚、退市风险、重大诉讼或停复牌',
    pattern: /立案调查|中国证监会立案|行政处罚|重大违法|退市风险|终止上市|暂停上市|实施(?:退市|其他)风险警示|(?:\*ST|ST)风险|重大诉讼|重大仲裁|财务造假|前期(?:重大)?会计差错更正|违规担保|实控人变更|实际控制人(?:发生)?变更|控股股东变更|控制权变更|重大事项停牌|股票停牌|基金清盘|触发清盘|终止基金合同/
  },
  {
    category: 'manager',
    level: 'high',
    label: '人事变动',
    reason: '涉及基金经理或核心高管变更',
    pattern: /基金经理(?:变更|离任|增聘|解聘)|董事长(?:辞职|离任|变更|被查|留置)|总经理(?:辞职|离任|变更)|核心技术人员离职/
  },
  {
    category: 'earnings',
    level: 'high',
    label: '业绩转折',
    reason: '涉及业绩预告、盈亏转折、大额减值或盈利指引变化',
    pattern: /业绩预告|业绩快报|业绩修正|预计(?:亏损|扭亏|大幅下降|同比下降|预亏|预减|预增|倍增)|净利润(?:同比)?(?:下降|下滑|亏损|暴跌|增长\d{2,3}%|预增|预减)|大额(?:资产|商誉|信用)?减值|计提(?:大额)?减值|盈利指引|产能(?:扩建|停产|受限)|重大合同(?:终止|违约|中标)/
  },
  {
    category: 'anomaly',
    level: 'medium',
    label: '交易异动',
    reason: '涉及股价异常波动、交易风险提示或监管问询',
    pattern: /交易异常波动|交易风险提示|监管函|警示函|关注函|问询函|通报批评|公开谴责|严重异常波动/
  },
  {
    category: 'capital',
    level: 'medium',
    label: '资本转折',
    reason: '涉及重大重组、并购、大额增减持、回购或基金申赎调整',
    pattern: /重大资产重组|筹划(?:重大|发行股份购买|收购|重组)|并购重组|要约收购|控股股东(?:增持|减持)|大股东(?:减持|增持)|股份回购|回购(?:方案|计划)|限售(?:股)?解禁|暂停(?:大额)?申购|恢复(?:大额)?申购|降低(?:管理|托管)?费率|费率优惠|基金(?:分红|拆分|折算)/
  },
  {
    category: 'policy',
    level: 'medium',
    label: '政策信号',
    reason: '涉及行业监管、进出口管制、关税、集采或重大产业政策变化',
    pattern: /出口管制|加征关税|关税(?:调整|反制)|制裁清单|实体清单|国家集采|集中带量采购|反垄断(?:调查|处罚)|行业监管(?:新规|细则)|产业政策|补贴(?:政策|退坡)|降准|降息|货币政策转向|国常会/
  }
];

export function classifyEventAlert(event) {
  const title = String(event?.title || '').trim();
  const summary = String(event?.summary || '').trim();
  const text = `${title} ${summary}`;
  if (!title) return { level: null, category: null, label: null, reason: null };

  for (const rule of RULES) {
    if (rule.pattern.test(title)) {
      return { level: rule.level, category: rule.category, label: rule.label, reason: rule.reason };
    }
  }
  if (ROUTINE_NOISE.test(title)) {
    return { level: null, category: null, label: null, reason: null };
  }
  for (const rule of RULES) {
    if (summary && rule.pattern.test(summary)) {
      return { level: rule.level === 'high' ? 'medium' : rule.level, category: rule.category, label: rule.label, reason: rule.reason };
    }
  }
  if (event?.kind === '公告' && Array.isArray(event.topics)) {
    const topicIds = new Set(event.topics.map(t => t.id));
    if (topicIds.has('earnings') && !/说明会|年报工作制度/.test(title)) {
      return { level: 'medium', category: 'earnings', label: '业绩动态', reason: '公司业绩相关重要公告' };
    }
    if (topicIds.has('capital') && /权益变动|重组|增持|减持|回购/.test(text)) {
      return { level: 'medium', category: 'capital', label: '资本转折', reason: '资本运作或重要权益变动' };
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

export function portfolioAlerts(events, model, now, { days = 14, fallbackDays = 30 } = {}) {
  const funds = model?.funds || [];
  const companies = model?.companies || [];
  const fundByCode = new Map(funds.map(f => [f.code, f]));
  const companyByCode = new Map(companies.map(c => [c.code, c]));
  const endDay = String(now || '').slice(0, 10);

  if (!funds.length || !Array.isArray(events) || !events.length) {
    return {
      items: [],
      byObject: new Map(),
      summary: { highCount: 0, mediumCount: 0, totalCount: 0, totalExposurePct: 0, windowDays: days }
    };
  }

  const collectForWindow = windowDays => {
    const out = [];
    const seen = new Set();
    for (const ev of events) {
      if (!ev?.id || seen.has(ev.id)) continue;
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
      seen.add(ev.id);

      // Compute exposure carefully: direct fund share if direct fund event; otherwise sum matched stocks' known portfolio shares.
      let exposurePct = null;
      const directFunds = [...matchedFunds.values()].filter(x => x.direct);
      if (directFunds.length) {
        exposurePct = directFunds.reduce((s, f) => s + (Number.isFinite(f.share) ? f.share : 0), 0);
      } else if (matchedStocks.size) {
        const known = [...matchedStocks.values()].filter(c => Number.isFinite(c.share));
        if (known.length) exposurePct = known.reduce((s, c) => s + c.share, 0);
      }

      const primaryObject = matchedStocks.size
        ? [...matchedStocks.values()].sort((a, b) => (b.share ?? -1) - (a.share ?? -1))[0]
        : directFunds.sort((a, b) => (b.share ?? -1) - (a.share ?? -1))[0];

      out.push({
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
        primaryObjectName: primaryObject?.name || ''
      });
    }

    const rank = { high: 2, medium: 1 };
    out.sort((a, b) =>
      (rank[b.level] - rank[a.level]) ||
      ((b.exposurePct ?? -1) - (a.exposurePct ?? -1)) ||
      String(b.event.date || '').localeCompare(String(a.event.date || '')) ||
      String(a.id).localeCompare(String(b.id))
    );
    return out;
  };

  let windowDays = days;
  let items = collectForWindow(days);
  if (!items.length && fallbackDays > days) {
    windowDays = fallbackDays;
    items = collectForWindow(fallbackDays);
  }

  const byObject = new Map();
  const rank = { high: 2, medium: 1 };
  const recordObject = (oid, alert) => {
    const prev = byObject.get(oid);
    if (!prev || rank[alert.level] > rank[prev.level] || (rank[alert.level] === rank[prev.level] && String(alert.event.date).localeCompare(String(prev.event.date)) > 0)) {
      byObject.set(oid, alert);
    }
  };

  const coveredStockShares = new Map();
  const coveredDirectFundShares = new Map();
  for (const item of items) {
    for (const s of item.matchedStocks) {
      recordObject(s.id, item);
      if (Number.isFinite(s.share)) coveredStockShares.set(s.id, s.share);
    }
    for (const f of item.matchedFunds) {
      if (f.direct) {
        recordObject(f.id, item);
        if (Number.isFinite(f.share)) coveredDirectFundShares.set(f.id, f.share);
      } else if (!byObject.has(f.id)) {
        // Mark indirectly impacted fund only if no direct alert already exists
        recordObject(f.id, { ...item, indirect: true });
      }
    }
  }

  const rawExposure =
    [...coveredDirectFundShares.values()].reduce((s, v) => s + v, 0) +
    [...coveredStockShares.values()].reduce((s, v) => s + v, 0);
  const totalExposurePct = Math.min(100, rawExposure);

  return {
    items,
    byObject,
    summary: {
      highCount: items.filter(x => x.level === 'high').length,
      mediumCount: items.filter(x => x.level === 'medium').length,
      totalCount: items.length,
      totalExposurePct,
      windowDays
    }
  };
}
