import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyEventAlert, portfolioAlerts } from '../dist/v25-alerts.mjs';

test('classifies high-signal turning points and filters routine procedural disclosures', () => {
  assert.equal(classifyEventAlert({ title: '关于公司收到中国证监会立案调查告知书的公告', kind: '公告' }).level, 'high');
  assert.equal(classifyEventAlert({ title: '易方达蓝筹精选混合关于基金经理变更的公告', kind: '公告' }).label, '人事变动');
  assert.equal(classifyEventAlert({ title: '宁德时代2026年度业绩预告：预计净利润同比预增45%', kind: '公告' }).label, '业绩转折');
  assert.equal(classifyEventAlert({ title: '关于半导体出口管制新规与关税调整的解读', kind: '资讯' }).label, '政策信号');
  assert.equal(classifyEventAlert({ title: '关于召开2026年第二次临时股东会的通知', kind: '公告' }).level, null);
  assert.equal(classifyEventAlert({ title: '关于续聘会计师事务所的公告', kind: '公告' }).level, null);
  assert.equal(classifyEventAlert({ title: '第八届董事会第四十六次会议决议公告', kind: '公告' }).level, null);
});

test('ranks portfolio alerts by severity and exposure while preserving unknown weights as null', () => {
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
  assert.equal(res.summary.highCount, 1);
  assert.equal(res.summary.mediumCount, 2);
  assert.equal(res.items[0].id, 'e-earnings');
  assert.equal(res.items[0].exposurePct, 8.4);
  assert.equal(res.items[1].id, 'e-fund');
  assert.equal(res.items[1].exposurePct, 40);
  assert.equal(res.items[2].id, 'e-policy');
  assert.equal(res.items[2].exposurePct, null);
  assert.equal(res.byObject.get('stock300750').id, 'e-earnings');
  assert.equal(res.byObject.get('fund000002').id, 'e-fund');
  assert.ok(Math.abs(res.summary.totalExposurePct - 48.4) < 1e-9);
});
