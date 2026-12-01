"""Drinks for the Soul Harvest page: every Classic item (id under 30000; the higher ids are Season of Discovery and
Forever items that may not be out) whose use spell, or the spell it triggers, restores mana while seated (aura 85, mod
power regen, mana, for 18 to 30 sec), with the mana per 5 sec and how long it lasts. Reads spelldb's client tables:
    python3 tools/drinks/gen.py ~/spelldb  ->  src/data/drinks.json"""
import csv, json, pathlib, re, sys

db = pathlib.Path(sys.argv[1]).expanduser() / 'data/csv'
rows = lambda name: csv.DictReader(open(db / f'{name}.csv', encoding='utf-8'))
sparse = {r['ID']: r for r in rows('ItemSparse')}
fx = {r['ID']: r for r in rows('ItemEffect')}
item_fx = {}
for r in rows('ItemXItemEffect'): item_fx.setdefault(r['ItemID'], []).append(fx.get(r['ItemEffectID']))
eff = {}
for r in rows('SpellEffect'): eff.setdefault(r['SpellID'], []).append(r)
misc = {r['SpellID']: r for r in rows('SpellMisc')}
dur = {r['ID']: int(r['Duration']) for r in rows('SpellDuration')}

def drink(spell, depth=0):
    """(mana per 5 sec, seconds) from the spell, or a spell it triggers"""
    for e in eff.get(spell, []):
        if e['EffectAura'] == '85' and e['EffectMiscValue_0'] == '0' and float(e['EffectBasePointsF']) > 0:
            secs = dur.get(misc.get(spell, {}).get('DurationIndex'), 0) // 1000
            if secs: return int(float(e['EffectBasePointsF'])), secs
        if depth < 1 and e['EffectTriggerSpell'] not in ('', '0'):
            got = drink(e['EffectTriggerSpell'], depth + 1)
            if got: return got
    return None

out = {}
for i, r in sparse.items():
    name = r['Display_lang']
    if int(i) >= 30000 or not name or re.search(r'\b(test|QA|deprecated|unused|monster)\b|^\[', name, re.I): continue
    for e in item_fx.get(i, []):
        got = e and drink(e['SpellID'])
        if got and got[0] >= 40 and 18 <= got[1] <= 30:
            per5, secs = got
            key = (name, per5, secs)   # same drink sold under several item ids: keep the lowest id
            if key not in out or int(i) < out[key]['id']:
                out[key] = {'id': int(i), 'name': name, 'level': int(r['RequiredLevel'] or 0), 'per5': per5, 'secs': secs}
            break
drinks = sorted(out.values(), key=lambda d: (d['per5'] * d['secs'], d['name']))
pathlib.Path(__file__).resolve().parents[2].joinpath('src/data/drinks.json').write_text(
    '[\n' + ',\n'.join(json.dumps(d, ensure_ascii=False) for d in drinks) + '\n]\n', encoding='utf-8')
print(len(drinks), 'drinks')
for d in drinks: print(d)
