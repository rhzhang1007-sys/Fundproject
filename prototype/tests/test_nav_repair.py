import copy
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from repair_nav_gap import AFTER, BEFORE, DAY, SOURCE, insert, load, repair, write

ROWS = [[BEFORE, 6.5976, 2.2433, 0.55], [DAY, 6.6035, 2.2452, 0.09], [AFTER, 6.578, 2.237, -0.39]]


def original():
    return dict(history=dict(status='ok', points=copy.deepcopy(ROWS[::2]), count=2),
                snapshot={'date': '2026-12-25'}, totalReturnVerified=False)


class RepairTest(unittest.TestCase):
    def test_only_the_gap_is_edited(self):
        row = original()
        self.assertTrue(insert(row, ROWS))
        self.assertFalse(insert(row, ROWS))
        self.assertEqual(row['history'], dict(status='ok', points=ROWS, count=3))
        self.assertEqual(row['snapshot'], original()['snapshot'])
        self.assertFalse(row['totalReturnVerified'])

    def test_rejects_conflicts_and_invalid_growth(self):
        for idx in [0, 1, 2]:
            row = original()
            if idx == 1:
                insert(row, copy.deepcopy(ROWS))
            bad = copy.deepcopy(ROWS)
            bad[idx][3] = 0
            with self.assertRaises(ValueError):
                insert(row, bad)
        bad[1][3] = None
        with self.assertRaises(ValueError):
            insert(original(), bad)

    def test_receipt_and_transaction(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            dist = root / 'prototype/dist/data'
            path = dist / 'v11/observations/00.json'
            source = root / 'prototype/repairs' / (DAY + '.json')
            write(dist / 'v11/market.json', {'calendar': {'dates': [BEFORE, DAY, AFTER]}})
            write(path, {'funds': {'510500': original()}})
            write(source, dict(date=DAY, source=SOURCE, funds={'510500': ROWS, '000001': ROWS}))
            write(dist / 'v11/observations/01.json', {'funds': {}})
            with self.assertRaises(ValueError):
                repair(root)
            self.assertEqual(load(path)['funds']['510500'], original())
            write(source, dict(date=DAY, source=SOURCE, funds={'510500': ROWS}))
            self.assertTrue(repair(root))
            self.assertFalse(repair(root))
            self.assertEqual(load(path)['funds']['510500']['history']['points'], ROWS)
