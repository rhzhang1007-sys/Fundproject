import json
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1] / 'scripts'
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

import refresh_public_data as u
import tag_turning_points as tp


class TurningPointsTaggingTest(unittest.TestCase):
    def test_candidate_filter_drops_routine_noise_and_keeps_real_turning_points(self):
        routine = {
            'id': 'r1', 'kind': '公告', 'date': '2026-12-21',
            'title': '关于召开2026年第四次临时股东会的通知',
            'entities': [{'kind': 'stock', 'code': '300750', 'name': '宁德时代'}]
        }
        cash_mgmt = {
            'id': 'r2', 'kind': '公告', 'date': '2026-12-21',
            'title': '关于继续使用闲置自有资金进行现金管理的公告',
            'entities': [{'kind': 'stock', 'code': '688498', 'name': '源杰科技'}]
        }
        earnings = {
            'id': 't1', 'kind': '公告', 'date': '2026-12-21',
            'title': '宁德时代2026年度业绩预告：预计净利润同比预增45%',
            'entities': [{'kind': 'stock', 'code': '300750', 'name': '宁德时代'}]
        }
        fund_notice = {
            'id': 't2', 'kind': '公告', 'date': '2026-12-21',
            'title': '关于暂停大额申购业务的公告',
            'entities': [{'kind': 'fund', 'code': '516160', 'name': '新能源ETF南方'}]
        }
        self.assertFalse(tp.is_candidate(routine))
        self.assertFalse(tp.is_candidate(cash_mgmt))
        self.assertTrue(tp.is_candidate(earnings))
        self.assertTrue(tp.is_candidate(fund_notice))

    def test_validator_rejects_hallucinated_numbers_and_preserves_grounded_tags(self):
        event = {
            'id': 'e1', 'date': '2026-12-21', 'kind': '公告',
            'title': '宁德时代业绩预告：预计2026年净利润同比预增45%',
            'summary': '海外储能出货增长带动盈利上行。'
        }
        good = tp.validate_tag_item({
            'id': 'e1', 'isTurningPoint': True, 'level': 'high', 'direction': 'positive',
            'category': 'earnings', 'label': '业绩转折', 'subject': '宁德时代',
            'summary': '预计2026年净利润同比预增45%，海外储能出货带动盈利上行。',
            'impact': '盈利指引显著向上，关注正式年报兑现情况。'
        }, event, 'glm-5.3-flash', '2026-12-22')
        self.assertIsNotNone(good)
        self.assertEqual(good['direction'], 'positive')
        self.assertEqual(good['subject'], '宁德时代')

        # Hallucinated number in summary (e.g. 99%) must be rejected!
        hallucinated = tp.validate_tag_item({
            'id': 'e1', 'isTurningPoint': True, 'level': 'high', 'direction': 'positive',
            'category': 'earnings', 'label': '业绩转折', 'subject': '宁德时代',
            'summary': '预计净利润大增99%，超出市场预期。',
            'impact': '关注年报。'
        }, event, 'glm-5.3-flash', '2026-12-22')
        self.assertIsNone(hallucinated)

        # False turning-point dismissal records compact level=none marker.
        dismissed = tp.validate_tag_item({
            'id': 'e1', 'isTurningPoint': False
        }, event, 'glm-5.3-flash', '2026-12-22')
        self.assertEqual(dismissed['level'], 'none')

    def test_batch_tag_events_caches_and_preserves_through_merge_events(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'prototype/dist/data/v12').mkdir(parents=True)
            events = [
                {
                    'id': 'ev-real', 'entityCode': '300750', 'entityName': '宁德时代',
                    'date': '2026-12-21', 'kind': '公告', 'source': '巨潮资讯',
                    'url': 'https://example.com/1',
                    'title': '宁德时代2026年度业绩预告：净利润预增45%',
                    'summary': '',
                    'entities': [{'kind': 'stock', 'code': '300750', 'name': '宁德时代', 'basis': 'source-security-code'}]
                },
                {
                    'id': 'ev-incidental', 'entityCode': '002179', 'entityName': '中航光电',
                    'date': '2026-12-21', 'kind': '资讯', 'source': '东方财富快讯',
                    'url': 'https://example.com/2',
                    'title': '阿莱德：拟收购源宝精密60%股权 构成重大资产重组',
                    'summary': '文中顺带提及产业链公司中航光电。',
                    'entities': [{'kind': 'stock', 'code': '002179', 'name': '中航光电', 'basis': 'unambiguous-name'}]
                }
            ]
            calls = []

            def fake_llm(sys_p, usr_p):
                calls.append(usr_p)
                return {
                    'items': [
                        {
                            'id': 'ev-real', 'isTurningPoint': True, 'level': 'high',
                            'direction': 'positive', 'category': 'earnings',
                            'label': '业绩转折', 'subject': '宁德时代',
                            'summary': '2026年业绩预告净利润预增45%。',
                            'impact': '基本面向上拐点，核对正式年报。'
                        },
                        {
                            'id': 'ev-incidental', 'isTurningPoint': True, 'level': 'medium',
                            'direction': 'neutral', 'category': 'capital',
                            'label': '股权与资本', 'subject': '阿莱德',
                            'summary': '阿莱德拟收购源宝精密60%股权构成重大资产重组。',
                            'impact': '事件主体为阿莱德。'
                        }
                    ]
                }

            cfg = {'newsLLM': {'enabled': True, 'maxCallsPerBatch': 4, 'batchSize': 10, 'maxRecordsPerBatch': 40}}
            report1 = tp.tag_events(root, events, cfg, as_of=date(2026, 12, 22), llm_call=fake_llm)
            self.assertEqual(report1['calls'], 1)
            self.assertEqual(report1['tagged'], 2)
            self.assertEqual(events[0]['turningPoint']['direction'], 'positive')
            self.assertEqual(events[1]['turningPoint']['subject'], '阿莱德')

            # Second run should hit cache and make zero LLM calls.
            events_copy = [{k: v for k, v in e.items() if k != 'turningPoint'} for e in events]
            report2 = tp.tag_events(root, events_copy, cfg, as_of=date(2026, 12, 22), llm_call=fake_llm)
            self.assertEqual(report2['calls'], 0)
            self.assertEqual(report2['cachedHits'], 2)
            self.assertEqual(events_copy[0]['turningPoint']['direction'], 'positive')

            # merge_events must preserve turningPoint across daily merges.
            active, _ = u.merge_events(events, [], date(2026, 12, 22))
            by_id = {e['id']: e for e in active}
            self.assertEqual(by_id['ev-real']['turningPoint']['label'], '业绩转折')


if __name__ == '__main__':
    unittest.main()
