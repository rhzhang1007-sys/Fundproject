"""Insert the missing 2026-12-16 public observation only between matching anchors."""
from collections import defaultdict
from pathlib import Path
import hashlib
import json
import math
import re
from build_global_foundation import load, write, shard

ROOT = Path(__file__).resolve().parents[2]
BEFORE, DAY, AFTER = '2026-12-15', '2026-12-16', '2026-12-17'
SOURCE = 'https://api.fund.eastmoney.com/f10/lsjz'


def valid(row):
    return (isinstance(row, list) and len(row) == 4
            and all(type(v) in (int, float) and math.isfinite(v) for v in row[1:])
            and row[1] > 0 and row[2] > 0 and row[3] > -100)


def insert(observation, rows):
    if (not isinstance(rows, list) or len(rows) != 3 or not all(map(valid, rows))
            or [r[0] for r in rows] != [BEFORE, DAY, AFTER]):
        raise ValueError('Malformed NAV repair evidence')
    history = observation.get('history') or {}
    points = history.get('points') or []
    if history.get('status') != 'ok' or not points:
        raise ValueError('No accepted observation history')
    dates = [p[0] for p in points]
    if dates != sorted(set(dates)):
        raise ValueError('Invalid observation order')
    if DAY in dates:
        if points[dates.index(DAY)] != rows[1]:
            raise ValueError('Refusing to replace an existing observation')
        return False
    if BEFORE not in dates or AFTER not in dates:
        raise ValueError('Missing adjacent observations')
    i = dates.index(AFTER)
    if points[i-1] != rows[0] or points[i] != rows[2]:
        raise ValueError('Source and accepted observations disagree')
    points.insert(i, rows[1])
    history['count'] = len(points)
    return True


def repair(root=ROOT):
    source = root / 'prototype/repairs' / (DAY + '.json')
    dist = root / 'prototype/dist/data'
    receipt = dist / 'v12/nav/repairs' / source.name
    digest = hashlib.sha256(source.read_bytes()).hexdigest()
    if receipt.exists():
        if load(receipt)['sha256'] != digest:
            raise ValueError('Evidence changed after a completed repair')
        return False
    data = load(source)
    if data.get('source') != SOURCE or data.get('date') != DAY or not data.get('funds'):
        raise ValueError('Unexpected input for historical repair')
    dates = load(dist / 'v11/market.json')['calendar']['dates']
    index = dates.index(DAY)
    if dates[index-1:index+2] != [BEFORE, DAY, AFTER]:
        raise ValueError('Unexpected trading calendar')
    groups = defaultdict(dict)
    for code, rows in data['funds'].items():
        if not re.fullmatch('[0-9]{6}', code):
            raise ValueError('Invalid fund code')
        groups[shard(code)][code] = rows
    changed = 0
    # Validate the entire batch before touching any accepted observation.
    for apply in [False, True]:
        for key, group in groups.items():
            path = dist / 'v11/observations' / (key + '.json')
            part = load(path)
            added = 0
            for code, rows in group.items():
                try:
                    added += insert(part['funds'][code], rows)
                except (KeyError, ValueError) as exc:
                    raise ValueError(f'{code}: {exc}') from exc
            if apply and added:
                write(path, part)
                changed += added
    write(receipt, dict(date=DAY, source=SOURCE, sha256=digest, inserted=changed,
                        alreadyPresent=len(data['funds']) - changed))
    return True


if __name__ == '__main__':
    print('changed=' + str(repair()).lower())
