"""Food and water for the Consumes page's "Food and water" line: every Classic item (id under 30000; the higher ids are
Season of Discovery and Forever items that may not be out) whose use spell, or a spell it triggers, restores health
(aura 84) or mana (aura 85) while seated, with how much in all and over how long, and its icon. Food that also makes you
well fed is left out (the page lists it by its buff). Reads spelldb's client tables:
    python3 tools/meals/gen.py ~/spelldb  ->  src/data/meals.json
The amounts are the spell's points per 5 sec times the duration, so they follow Forever's numbers (25% above Classic's)."""
import csv, json, pathlib, re, sys

SPELLDB = pathlib.Path(sys.argv[1]).expanduser()
db = SPELLDB / 'data/csv'
rows = lambda name: csv.DictReader(open(db / f'{name}.csv', encoding='utf-8'))
ROOT = pathlib.Path(__file__).resolve().parents[2]
icons = json.loads((SPELLDB / 'data/reference/icons.json').read_text())
item = {r['ID']: r for r in rows('Item')}
sparse = {r['ID']: r for r in rows('ItemSparse')}
fx = {r['ID']: r for r in rows('ItemEffect')}
item_fx = {}
for r in rows('ItemXItemEffect'): item_fx.setdefault(r['ItemID'], []).append(fx.get(r['ItemEffectID']))
eff = {}
for r in rows('SpellEffect'): eff.setdefault(r['SpellID'], []).append(r)
misc = {r['SpellID']: r for r in rows('SpellMisc')}
dur = {r['ID']: int(r['Duration']) for r in rows('SpellDuration')}
buffed = {c['id'] for c in json.loads((ROOT / 'src/data/consumes.json').read_text())['items']}


def restores(spell, depth=0):
    """{'health': total, 'mana': total, 'secs': n} from the spell and the spells it triggers; a well-fed buff (aura 23,
    a periodic trigger) marks it as buff food"""
    got = {'health': 0, 'mana': 0, 'secs': 0, 'fed': False}
    for e in eff.get(spell, []):
        aura, pts = e['EffectAura'], float(e['EffectBasePointsF'] or 0)
        secs = dur.get(misc.get(spell, {}).get('DurationIndex'), 0) // 1000
        if aura == '84' and pts > 0 and secs:
            got['health'] += round(pts * secs / 5); got['secs'] = secs
        elif aura == '85' and e['EffectMiscValue_0'] == '0' and pts > 0 and secs:
            got['mana'] += round(pts * secs / 5); got['secs'] = secs
        elif aura == '23': got['fed'] = True
        if depth < 1 and e['EffectTriggerSpell'] not in ('', '0'):
            sub = restores(e['EffectTriggerSpell'], depth + 1)
            got['health'] += sub['health']; got['mana'] += sub['mana']
            got['secs'] = got['secs'] or sub['secs']; got['fed'] = got['fed'] or sub['fed']
    return got


out = {}
for i, r in sparse.items():
    name = r['Display_lang']
    if int(i) >= 30000 or int(i) in buffed or not name or re.search(r'\b(test|QA|deprecated|unused|monster)\b|^\[', name, re.I): continue
    for e in item_fx.get(i, []):
        if not e: continue
        got = restores(e['SpellID'])
        if got['fed'] or not (got['health'] or got['mana']) or not 15 <= got['secs'] <= 30: continue
        key = (name, got['health'], got['mana'])   # one item sold under several ids: keep the lowest
        if key not in out or int(i) < out[key]['id']:
            out[key] = {'id': int(i), 'name': name, 'level': int(r['RequiredLevel'] or 0),
                        'icon': icons.get(item.get(i, {}).get('IconFileDataID', ''), None),
                        'health': got['health'], 'mana': got['mana'], 'secs': got['secs']}
        break
meals = sorted(out.values(), key=lambda m: (m['health'] + m['mana'], m['name']))
(ROOT / 'src/data/meals.json').write_text('[\n' + ',\n'.join(json.dumps(m, ensure_ascii=False) for m in meals) + '\n]\n', encoding='utf-8')
print(len(meals), 'meals:', sum(1 for m in meals if m['health']), 'restore health,', sum(1 for m in meals if m['mana']), 'mana')
for m in meals[-15:]: print(m)
