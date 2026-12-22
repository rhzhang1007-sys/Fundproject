import test from 'node:test';
import assert from 'node:assert/strict';
import { ALERT_THRESHOLDS, classifyEventAlert, isPrimaryEntityForEvent, portfolioAlerts } from '../dist/v25-alerts.mjs';

test('classifies high-signal turning points with direction and filters routine procedural disclosures', () => {
  const gov = classifyEventAlert({ title: '关于公司收到中国证监会立案调查告知书的公告', kind: '公告' });
  assert.equal(gov.level, 'high');
  assert.equal(gov.direction, 'negative');
  assert.equal(gov.directionLabel, '偏利空');

  const mgr = classifyEventAlert({ title: '易方达蓝筹精选混合关于基金经理变更的公告', kind: '公告' });
  assert.equal(mgr.label, '人事变动');

  const earn = classifyEventAlert({ title: '宁德时代2026年度业绩预告：预计净利润同比预增45%', kind: '公告' });
  assert.equal(earn.label, '业绩转折');
  assert.equal(earn.direction, 'positive');
  assert.equal(earn.directionLabel, '偏利好');

  const pol = classifyEventAlert({ title: '关于半导体出口管制新规与关税调整的解读', kind: '资讯' });
  assert.equal(pol.label, '政策转折');
  assert.equal(pol.direction, 'negative');

  const move = classifyEventAlert({ title: '寒武纪午后大涨超14% 股价重回1000元大关', kind: '资讯' });
  assert.equal(move.level, 'medium');
  assert.equal(move.direction, 'positive');

  // Routine procedural & noise notices must be excluded.
  for (const title of [
    '关于召开2026年第二次临时股东会的通知',
    '关于续聘会计师事务所的公告',
    '第八届董事会第四十六次会议决议公告',
    '关于参股公司股权重组暨关联交易的公告',
    '关于回购股份进展公告',
    '2026年限制性股票激励计划实施完毕公告',
    '关于2026年度日常关联交易预计的公告',
    '关于继续使用闲置自有资金进行现金管理的公告',
    '港股午评：恒生指数涨1.04%'
  ]) {
    assert.equal(classifyEventAlert({ title, kind: '公告' }).level, null, title);
  }
});

test('prefers verified LLM turningPoint tags and respects AI dismissal & protagonist verification', () => {
  const aiEvent = {
    id: 'e-ai-subtle', date: '2026-12-21', kind: '资讯', source: '东方财富快讯',
    title: '宁德时代海外大客户调整长单条款',
    entities: [{ kind: 'stock', code: '300750', name: '宁德时代', basis: 'unambiguous-name' }],
    turningPoint: {
      level: 'high', direction: 'negative', category: 'industry',
      label: '订单转折', subject: '宁德时代',
      summary: '海外大客户调整长单条款，可能影响后续出货节奏。',
      impact: '关注后续季报毛利率与海外订单披露。',
      basis: 'turning-point-batch-v1'
    }
  };
  const cls = classifyEventAlert(aiEvent);
  assert.equal(cls.aiTagged, true);
  assert.equal(cls.sourceTag, 'AI 语义识别');
  assert.equal(cls.direction, 'negative');
  assert.equal(cls.label, '订单转折');
  assert.equal(cls.subject, '宁德时代');

  const dismissedEvent = {
    id: 'e-ai-none', date: '2026-12-21', kind: '公告',
    title: '关于股票交易异常波动的公告',
    turningPoint: { level: 'none', basis: 'turning-point-batch-v1' }
  };
  const dismissed = classifyEventAlert(dismissedEvent);
  assert.equal(dismissed.level, null);
  assert.equal(dismissed.dismissedByAI, true);

  // Incidental mention in fast-news body must NOT trigger alert on unrelated company.
  const incidental = {
    id: 'e-incidental', date: '2026-12-21', kind: '资讯',
    title: '阿莱德：拟收购源宝精密60%股权 构成重大资产重组',
    entities: [{ kind: 'stock', code: '002179', name: '中航光电', basis: 'unambiguous-name' }]
  };
  const incCls = classifyEventAlert(incidental);
  assert.equal(
    isPrimaryEntityForEvent(incidental, incidental.entities[0], incCls, { code: '002179', name: '中航光电' }),
    false
  );
});

test('ranks portfolio alerts with unified 14d->30d window, exposure thresholds, deduplication, and read state', () => {
  const companies = [];
  for (let i = 1; i <= 35; i += 1) {
    const code = String(600000 + i);
    companies.push({
      id: `stock${code}`,
      code,
      name: `重仓股${i}`,
      share: i === 1 ? 2.5 : i === 2 ? 0.5 : i === 33 ? 0.08 : 0.4,
      paths: [{ fundId: 'fund510500', code: '510500', name: '中证500ETF', weight: i === 1 ? 5 : 1 }]
    });
  }
  const model = {
    funds: [{ id: 'fund510500', code: '510500', name: '中证500ETF', share: 100 }],
    companies
  };
  const events = [
    // Two events on heavy stock 600001 (2.5%) -> deduplicated into 1 with relatedCount = 2.
    {
      id: 'e-heavy-high', date: '2026-12-20', kind: '公告', source: '巨潮资讯',
      title: '关于收到中国证监会立案调查告知书的公告',
      entities: [{ kind: 'stock', code: '600001', name: '重仓股1', basis: 'source-security-code' }]
    },
    {
      id: 'e-heavy-med', date: '2026-12-19', kind: '公告', source: '巨潮资讯',
      title: '关于股票交易异常波动的公告',
      entities: [{ kind: 'stock', code: '600001', name: '重仓股1', basis: 'source-security-code' }]
    },
    // Alert 20 days ago -> automatically included when 14d has fewer than minDesiredCount (3) items!
    {
      id: 'e-20d-ago', date: '2026-12-01', kind: '公告', source: '巨潮资讯',
      title: '2026年度业绩预告：预计净利润同比预增50%',
      entities: [{ kind: 'stock', code: '600002', name: '重仓股2', basis: 'source-security-code' }]
    },
    // Rank-33 tiny stock (0.08% < minHighExposurePct 0.20%, outside top 30) -> filtered out.
    {
      id: 'e-tiny-high', date: '2026-12-21', kind: '公告', source: '巨潮资讯',
      title: '关于公司董事长辞职的公告',
      entities: [{ kind: 'stock', code: '600033', name: '重仓股33', basis: 'source-security-code' }]
    },
    // Incidental fast-news mentioning heavy stock 600001 only in body -> filtered out!
    {
      id: 'e-incidental-fast', date: '2026-12-21', kind: '资讯', source: '东方财富快讯',
      title: '无关公司甲：拟筹划重大资产重组',
      entities: [{ kind: 'stock', code: '600001', name: '重仓股1', basis: 'unambiguous-name' }]
    }
  ];

  assert.equal(ALERT_THRESHOLDS.defaultDays, 14);
  assert.equal(ALERT_THRESHOLDS.fallbackDays, 30);

  const res = portfolioAlerts(events, model, '2026-12-22');
  assert.equal(res.summary.windowDays, 30);
  assert.equal(res.summary.totalCount, 2);
  assert.equal(res.summary.unreadCount, 2);
  assert.equal(res.summary.negativeCount, 1);
  assert.equal(res.summary.positiveCount, 1);
  assert.equal(res.items[0].id, 'e-heavy-high');
  assert.equal(res.items[0].relatedCount, 2);
  assert.deepEqual(res.items[0].relatedIds, ['e-heavy-high', 'e-heavy-med']);
  assert.equal(res.items[1].id, 'e-20d-ago');
  assert.equal(res.eventIds.has('e-heavy-high'), true);
  assert.equal(res.eventIds.has('e-incidental-fast'), false);

  // Marking all related IDs read moves top alert behind unread and updates unread exposure.
  const partialRead = portfolioAlerts(events, model, '2026-12-22', {
    readIds: new Set(['e-heavy-high', 'e-heavy-med'])
  });
  assert.equal(partialRead.summary.unreadCount, 1);
  assert.equal(partialRead.items[0].id, 'e-20d-ago');
  assert.equal(partialRead.items[0].read, false);
  assert.equal(partialRead.items[1].id, 'e-heavy-high');
  assert.equal(partialRead.items[1].read, true);
  assert.ok(Math.abs(partialRead.summary.unreadExposurePct - 0.5) < 1e-9);
});
