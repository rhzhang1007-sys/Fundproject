import test from 'node:test';
import assert from 'node:assert/strict';
import { ALERT_THRESHOLDS, classifyEventAlert, portfolioAlerts } from '../dist/v25-alerts.mjs';

test('classifies high-signal turning points and filters routine procedural disclosures', () => {
  assert.equal(classifyEventAlert({ title: '关于公司收到中国证监会立案调查告知书的公告', kind: '公告' }).level, 'high');
  assert.equal(classifyEventAlert({ title: '易方达蓝筹精选混合关于基金经理变更的公告', kind: '公告' }).label, '人事变动');
  assert.equal(classifyEventAlert({ title: '宁德时代2026年度业绩预告：预计净利润同比预增45%', kind: '公告' }).label, '业绩转折');
  assert.equal(classifyEventAlert({ title: '关于半导体出口管制新规与关税调整的解读', kind: '资讯' }).label, '政策转折');
  assert.equal(classifyEventAlert({ title: '关于召开2026年第二次临时股东会的通知', kind: '公告' }).level, null);
  assert.equal(classifyEventAlert({ title: '关于续聘会计师事务所的公告', kind: '公告' }).level, null);
  assert.equal(classifyEventAlert({ title: '第八届董事会第四十六次会议决议公告', kind: '公告' }).level, null);
  // Routine corporate/subsidiary/equity-incentive noise must be excluded.
  assert.equal(classifyEventAlert({ title: '关于参股公司股权重组暨关联交易的公告', kind: '公告' }).level, null);
  assert.equal(classifyEventAlert({ title: '关于回购股份进展公告', kind: '公告' }).level, null);
  assert.equal(classifyEventAlert({ title: '2026年限制性股票激励计划实施完毕公告', kind: '公告' }).level, null);
  assert.equal(classifyEventAlert({ title: '关于2026年度日常关联交易预计的公告', kind: '公告' }).level, null);
});

test('ranks portfolio alerts by severity, exposure, explicit subject and preserves unknown weights as null', () => {
  const model = {
    funds: [
      { id: 'fund000001', code: '000001', name: '基金甲', share: 60 },
      { id: 'fund000002', code: '000002', name: '基金乙', share: 40 }
    ],
    companies: [
      {
        id: 'stock300750', code: '300750', name: '宁德时代', share: 8.4,
        paths: [{ fundId: 'fund000001', code: '000001', name: '基金甲', weight: 14 }]
      },
      {
        id: 'stock002371', code: '002371', name: '北方华创', share: null,
        paths: [{ fundId: 'fund000002', code: '000002', name: '基金乙', weight: null }]
      }
    ]
  };
  const events = [
    {
      id: 'e-routine', date: '2026-12-19', kind: '公告', source: '巨潮资讯',
      title: '关于召开2026年第二次临时股东会的通知',
      entities: [{ kind: 'stock', code: '300750', name: '宁德时代' }]
    },
    {
      id: 'e-policy', date: '2026-12-18', kind: '资讯', source: '东方财富快讯',
      title: '半导体出口管制细则更新',
      entities: [{ kind: 'stock', code: '002371', name: '北方华创' }]
    },
    {
      id: 'e-earnings', date: '2026-12-19', kind: '公告', source: '巨潮资讯',
      title: '宁德时代业绩预告：海外产能扩建带动盈利指引上修',
      entities: [{ kind: 'stock', code: '300750', name: '宁德时代' }]
    },
    {
      id: 'e-fund', date: '2026-12-19', kind: '公告', source: '巨潮资讯',
      title: '基金乙关于暂停大额申购的公告',
      entities: [{ kind: 'fund', code: '000002', name: '基金乙' }]
    }
  ];

  const res = portfolioAlerts(events, model, '2026-12-20');
  assert.equal(res.summary.totalCount, 3);
  assert.equal(res.summary.unreadCount, 3);
  assert.equal(res.summary.highCount, 1);
  assert.equal(res.summary.mediumCount, 2);
  assert.equal(res.items[0].id, 'e-earnings');
  assert.equal(res.items[0].exposurePct, 8.4);
  assert.equal(res.items[0].subjectKind, 'stock');
  assert.equal(res.items[0].primaryObjectName, '宁德时代');
  assert.equal(res.items[0].primaryObjectCode, '300750');
  assert.equal(res.items[1].id, 'e-fund');
  assert.equal(res.items[1].exposurePct, 40);
  assert.equal(res.items[1].subjectKind, 'fund');
  assert.equal(res.items[1].primaryObjectName, '基金乙');
  assert.equal(res.items[2].id, 'e-policy');
  assert.equal(res.items[2].exposurePct, null);
  assert.equal(res.byObject.get('stock300750').id, 'e-earnings');
  assert.equal(res.byObject.get('fund000002').id, 'e-fund');
  assert.ok(Math.abs(res.summary.totalExposurePct - 48.4) < 1e-9);
  assert.ok(Math.abs(res.summary.unreadExposurePct - 48.4) < 1e-9);
});

test('enforces exposure thresholds, per-object deduplication, and read/unread state', () => {
  const companies = [];
  for (let i = 1; i <= 30; i += 1) {
    const code = String(600000 + i);
    companies.push({
      id: `stock${code}`,
      code,
      name: `重仓股${i}`,
      share: i === 1 ? 2.5 : i === 2 ? 0.5 : i === 28 ? 0.08 : 0.4,
      paths: [{ fundId: 'fund510500', code: '510500', name: '中证500ETF', weight: i === 1 ? 5 : 1 }]
    });
  }
  const model = {
    funds: [{ id: 'fund510500', code: '510500', name: '中证500ETF', share: 100 }],
    companies
  };
  const events = [
    // Two events on the same heavy stock (600001, 2.5%) -> deduplicated into 1 with relatedCount = 2.
    {
      id: 'e-heavy-high', date: '2026-12-19', kind: '公告', source: '巨潮资讯',
      title: '关于收到中国证监会立案调查告知书的公告',
      entities: [{ kind: 'stock', code: '600001', name: '重仓股1' }]
    },
    {
      id: 'e-heavy-med', date: '2026-12-18', kind: '公告', source: '巨潮资讯',
      title: '关于股票交易异常波动的公告',
      entities: [{ kind: 'stock', code: '600001', name: '重仓股1' }]
    },
    // Medium alert on 0.5% stock (< minMediumExposurePct 0.80%) -> filtered out.
    {
      id: 'e-mid-lowexp', date: '2026-12-19', kind: '公告', source: '巨潮资讯',
      title: '关于股票交易异常波动的公告',
      entities: [{ kind: 'stock', code: '600002', name: '重仓股2' }]
    },
    // High alert on rank-28 tiny stock (0.08% < minHighExposurePct 0.30%, outside top 25) -> filtered out.
    {
      id: 'e-tiny-high', date: '2026-12-19', kind: '公告', source: '巨潮资讯',
      title: '关于公司董事长辞职的公告',
      entities: [{ kind: 'stock', code: '600028', name: '重仓股28' }]
    },
    // High alert on 0.5% stock (>= 0.30%) -> kept.
    {
      id: 'e-mid-high', date: '2026-12-18', kind: '公告', source: '巨潮资讯',
      title: '2026年度业绩预告：预计净利润同比下降60%',
      entities: [{ kind: 'stock', code: '600002', name: '重仓股2' }]
    }
  ];

  assert.equal(ALERT_THRESHOLDS.minHighExposurePct, 0.3);
  assert.equal(ALERT_THRESHOLDS.minMediumExposurePct, 0.8);

  const unreadRes = portfolioAlerts(events, model, '2026-12-20');
  assert.equal(unreadRes.summary.totalCount, 2);
  assert.equal(unreadRes.summary.unreadCount, 2);
  assert.equal(unreadRes.items[0].id, 'e-heavy-high');
  assert.equal(unreadRes.items[0].relatedCount, 2);
  assert.deepEqual(unreadRes.items[0].relatedIds, ['e-heavy-high', 'e-heavy-med']);
  assert.equal(unreadRes.items[1].id, 'e-mid-high');

  // Marking all related IDs of the top alert read moves it behind unread items and updates unread counters.
  const partialRead = portfolioAlerts(events, model, '2026-12-20', {
    readIds: new Set(['e-heavy-high', 'e-heavy-med'])
  });
  assert.equal(partialRead.summary.totalCount, 2);
  assert.equal(partialRead.summary.unreadCount, 1);
  assert.equal(partialRead.items[0].id, 'e-mid-high');
  assert.equal(partialRead.items[0].read, false);
  assert.equal(partialRead.items[1].id, 'e-heavy-high');
  assert.equal(partialRead.items[1].read, true);
  assert.ok(Math.abs(partialRead.summary.unreadExposurePct - 0.5) < 1e-9);
});
