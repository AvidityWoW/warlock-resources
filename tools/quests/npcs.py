"""Who starts and who ends each class quest, for the Class quests page: writes src/data/quest-npcs.json.

Usage: python3 tools/quests/npcs.py <cmangos classic-db .sql> <quest ids .json>
The ids come from src/data/quests.ts:
  npx tsx -e "import {CHAINS} from './src/data/quests.ts'; const ids=new Set(); for(const c of CHAINS) for(const r of c.routes)
    for(const s of r.steps){ if(s.link!==false) ids.add(s.id); for(const f of s.fork??[]) ids.add(f.id);} console.log(JSON.stringify([...ids]))"
Classic's creature_questrelation / involvedrelation give the NPCs (every name checked against Forever's NPC tooltips on
2026-11-28). A quest many NPCs give gets a label instead (LABELS). Forever's own quests (the Incubus chain) aren't in
Classic's data, so FOREVER gives what their objective text names; a start left out is shown as unknown.
"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'weapons'))
import cdb

LABELS = {8419: 'Any Warlock trainer', 7562: 'A demon trainer'}
FOREVER = {
    65602: {'end': [6122]},
    65603: {'start': [6122], 'end': [6122]},
    65601: {'end': [3363]},           # "Speak with Magar"
    65610: {'start': [3363], 'end': [5875]},
    65604: {'start': [5875], 'end': [5875]},
    65593: {'end': [5675]},
    65597: {'start': [5675], 'end': [5675]},
}
NAMES = {3363: 'Magar'}   # Forever's names for NPCs only FOREVER uses

sql, ids_path = sys.argv[1:3]
ids = json.load(open(ids_path))
t = cdb.load(sql, ['creature_questrelation', 'creature_involvedrelation', 'creature_template'])
name = {int(r['Entry']): r['Name'] for r in t['creature_template']} | NAMES
rel = {k: {} for k in ('start', 'end')}
for k, table in (('start', 'creature_questrelation'), ('end', 'creature_involvedrelation')):
    for r in t[table]:
        rel[k].setdefault(int(r['quest']), []).append(int(r['id']))

out = {}
for q in ids:
    e = {}
    for k in ('start', 'end'):
        who = FOREVER[q].get(k, []) if q in FOREVER else rel[k].get(q, [])
        if k == 'start' and q in LABELS: e[k] = {'label': LABELS[q]}
        elif len(who) == 1: e[k] = {'id': who[0], 'name': name[who[0]]}
        elif who: sys.exit(f'quest {q}: {len(who)} NPCs {k} it; give it a label')
    out[q] = e
path = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'data', 'quest-npcs.json')
json.dump(out, open(path, 'w'), indent=1, ensure_ascii=False)
print(f'{len(out)} quests -> {os.path.normpath(path)}')
