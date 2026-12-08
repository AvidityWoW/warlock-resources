#!/usr/bin/env python3
"""Build src/data/consumes.json: the consumables worth a warlock's bag slot in WoW Forever.

    python3 tools/consumes/gen.py ~/spelldb

Every consumable (item class 0) in the Forever client is read with its use text (spelldb), and sorted into a group by the
rules in `group_of`: flasks, elixirs, burst potions (and the Caustic Smog Potion), Stratholme Holy Water, first aid (a bandage and cures), protection potions, mana and health, weapon oils, food, Intellect scrolls and engineering explosives (grenades, bombs, dynamite and the sapper), and the target dummies. Mana and health is
then split by shared cooldown (the client's spell category): potions, and the healthstone group (healthstones, runes,
Felwood's plants), which has a cooldown of its own. Within a group,
`line_of` names the buff an item gives (Fortitude, Defense, Spell damage), so the page can put like buffs together. Anything that fits none is left out; `EXTRA` adds the few the rules miss: the runes and the
Lesser oils (not filed as consumables), Felwood's plants (bind on pickup), the healthstones and weapon stones you conjure, and `QUEST`, the bind-on-pickup
buffs from repeatable quests, which are grouped by where you get them. Then Wowhead's Forever item XML (cached in tools/consumes/wowhead-cache/, not
committed; delete it to ask again) gives the source, the icon and, for crafted ones, the materials. An item with no source on Wowhead
is left out: the client is full of consumables that aren't in the game (test items, Season of Discovery leftovers).
"""
import csv, datetime, json, pathlib, re, subprocess, sys, time

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'src/data/consumes.json'
CACHE = pathlib.Path(__file__).parent / 'wowhead-cache'
SPELLDB = pathlib.Path(sys.argv[1]).expanduser().resolve()
sys.path.insert(0, str(SPELLDB))
import os; os.chdir(SPELLDB)
from spellbook import items                      # noqa: E402
from spellbook.config import BUILD               # noqa: E402

KIND = {1: 'Crafted', 2: 'Drop', 4: 'Quest', 5: 'Vendor', 16: 'Fished'}   # Wowhead's source ids
LINK = {1: 'npc', 2: 'object', 5: 'quest', 6: 'spell'}      # sourcemore's t
SKILL = {171: 'Alchemy', 185: 'Cooking', 333: 'Enchanting', 202: 'Engineering', 164: 'Blacksmithing', 165: 'Leatherworking',
         197: 'Tailoring', 129: 'First Aid', 356: 'Fishing', 773: 'Inscription'}
SKIP = re.compile(r'Perishable|Endless|Experience|Testing|McWeaksauce', re.I)
EXTRA = {12662: 'restore', 20520: 'restore',   # Demonic Rune, Dark Rune: trade goods in the client
         11951: 'restore', 11952: 'restore',   # Whipper Root Tuber, Night Dragon's Breath: bind on pickup
         20746: 'oil', 20747: 'oil'}           # Lesser Wizard Oil, Lesser Mana Oil: Enchanting trade goods in Forever's client
HEALTHSTONE = {5512: 6201, 5511: 6202, 5509: 5699, 5510: 11729, 9421: 11730}   # the stone each Create Healthstone rank makes, untalented
EXTRA.update({i: 'restore' for i in HEALTHSTONE})
# the Warlock's weapon stones, by the Create spell that conjures each; they need no level, so the spell's level stands in
FIRESTONE = {1254: 6366, 13699: 17951, 13700: 17952, 13701: 17953}
SPELLSTONE = {5522: 2362, 13602: 17727, 13603: 17728}
WSTONE = FIRESTONE | SPELLSTONE
EXTRA.update({i: 'wstone' for i in WSTONE})
# Un'Goro's power crystal buffs (bind on pickup, filed as quest items): each goes in with what it's like
# liquor: a buff that stacks with food (Rumsey Rum Light, Rumsey Rum, Dark, Black Label, Gordok Green Grog, Kreeg's
# Stout Beatdown; some are bind on pickup or not filed as food)
EXTRA.update({i: 'liquor' for i in (20709, 17048, 21114, 21151, 18269, 18284)})
EXTRA[13452] = 'elixir'   # Elixir of the Mongoose: Agility, which the elixir rules leave out, but also 2% crit
EXTRA[250351] = 'elixir'  # Elixir of the Grizzly: Strength and 2% crit; no use for the Strength, but it may be the cheaper crit
EXTRA.update({11563: 'elixir', 11564: 'elixir', 11566: 'boom', 11562: 'stone'})   # Crystal Force (Spirit), Crystal Ward (armor), Crystal Charge, Crystal Restore (a heal off the potion cooldown)
EXTRA[250951] = 'burst'   # Caustic Smog Potion: Nature damage over an area, on the potion cooldown
# potions for getting out of trouble: Limited Invulnerability, Free Action and Swiftness ('restore' files them by their
# cooldown, the potions'); and Stratholme Holy Water (bind on pickup, from Stratholme) for packs of Undead, a throwable
# that goes with the explosives
EXTRA.update({i: 'restore' for i in (3387, 5634, 2459)})
EXTRA[13180] = 'utility'
EXTRA[8956] = 'utility'   # Oil of Immolation: fire around you for 15 sec, on a cooldown of its own (with Gift of Arthas)
EXTRA[252487] = 'kit'     # Mystic Rugged Armor Kit: Forever's, a permanent upgrade (spell power and armor) for chest, legs, hands or feet
# use text the client leaves unfilled ($ec1, $ec2): written out from the enchant it applies (SpellItemEnchantment 8492:
# Spell Power +6, Armor +40, items of level 35 and up)
TEXT = {252487: 'Permanently adds 6 Spell Power and 40 armor to an item worn on the chest, legs, hands or feet, of item level 35 or higher.'}
# first aid, none of it on the potions' cooldown: Heavy Runecloth Bandage, Powerful Anti-Venom, and Forever's Powerful
# Poultice (diseases) and Surgical Tourniquet (bleeds)
EXTRA.update({i: 'aid' for i in (14530, 19440, 255719, 255722)})
EXTRA.update({i: 'dummy' for i in (4366, 4392, 16023)})   # Target Dummy, Advanced and Masterwork: Engineering, they pull monsters off you
POTION_CD, STONE_CD = 4, 1153                 # spell categories: each is one shared 2 min cooldown
# bind-on-pickup buffs handed out by repeatable quests, by place (that place is their heading on the page)
QUEST = {8423: 'Blasted Lands', 8411: 'Blasted Lands', 8424: 'Blasted Lands',      # Cerebral Cortex Compound, Lung Juice Cocktail, Gizzard Gum
         20079: "Zul'Gurub", 20081: "Zul'Gurub", 20080: "Zul'Gurub",              # Spirit, Swiftness and Sheen of Zanza
         **{i: 'Winterspring' for i in (12458, 12451, 12460, 12450, 12459, 12455, 12457)}}   # the Jujus: Guile, Power, Might, Flurry, Escape, Ember, Chill
EXTRA.update({i: 'quest' for i in QUEST})
# where Wowhead's Forever pages give no source: how Classic hands them out
FALLBACK = {11951: 'Cleansed Whipper Root in Felwood (as in Classic)', 11952: "Cleansed Night Dragon in Felwood (as in Classic)"}
DROP = {13447,    # Elixir of the Sages: left off the page
        21023,    # Dirge's Kickin' Chimaerok Chops: not in this phase
        23123,    # Blessed Wizard Oil: from the Scourge Invasion event only
        12451, 12460, 12450, 12459}   # Juju Power, Might, Flurry and Escape: melee and dodge, none for a caster
FOOD = r'(?:Spell Damage|Intellect|Critical Strike chance|Stamina)'   # what a Warlock eats for
OTHER_SCHOOL = re.compile(r'\b(frost|holy|nature|arcane spell)\b', re.I)


def group_of(x, text):
    """Which section an item goes in, or None."""
    sub, bop = x['subName'], x['bonding'] == 'Binds when picked up'
    if SKIP.search(x['name']) or x['origin'] == 'sod': return None
    if re.search(r'applied to target weapon', text) and re.search(r'spell damage|mana', text): return 'oil'
    if bop: return None
    if sub == 'Flasks': return None if re.search(r'turn to stone|dodged', text) else 'flask'
    if sub == 'Elixirs':
        if re.search(r'spell (fire |shadow )?damage|(fire|shadow) spell damage|damage done by magical', text, re.I) and not OTHER_SCHOOL.search(text): return 'elixir'
        if re.search(r'Intellect|Spirit|(mana|health) (every|per)|maximum health|Increases armor', text, re.I) and not re.search(r'Agility', text): return 'elixir'
        return None
    if sub == 'Potions':
        if re.search(r'Spell Damage', text): return 'burst'
        if re.search(r'^Absorbs \d+ (fire|shadow|frost|nature|arcane) damage', text): return 'prot'   # not Holy: next to nothing hits a Warlock with it
        if re.search(r'suffer 75%', text): return None   # Discolored Healing Potions: health now, most of it back as damage after
        if re.search(r'(Restores|heals) [\d%]+ ?(mana|health)|Restores \d+ mana and', text) and 'Battlegrounds' not in text: return 'restore'
        return None
    if re.search(r'mana at the cost|Restores \d+ to \d+ mana', text): return 'restore'
    if sub == 'Scrolls' and 'Intellect' in text and 'familiar' not in text: return 'scroll'   # the familiar scrolls work only for mages
    if sub == 'Explosives' and not bop:
        if re.search(r'Explodes when triggered', text): return 'sapper'
        if re.search(r'Inflicts \d+ Fire damage|^Burns \d+ mana', text) and re.search(r'Grenade|Bomb|Dynamite', x['name']): return 'boom'
        return None
    if sub == 'Food & Drink' and re.search(rf'well fed and gain \d+%? {FOOD} for', text, re.I): return 'food'   # not "Stamina and Spirit" (holiday sweets)
    return None


# the buff an item gives, first match wins; this is also the order the lines come in within a group
LINES = [('Armor kit', r'^Permanently adds'), ('Fire aura', r'radius around the caster'),
         ('Firestone', r'Imbues your weapon with Fire'), ('Spellstone', r'Imbues your weapon with Shadow'), ('Mount Hyjal', r'While in Mount Hyjal'), 
         ('Grenade', r'(?!)'), ('Bomb', r'(?!)'), ('Dynamite', r'(?!)'),   # explosives go by their name (see BOOM), not their text
         ('Sapper', r'Explodes when triggered'),
         ('Target dummy', r'target dummy'),
         ('Physical immunity', r'immune to physical'), ('Free action', r'immune to Stun'), ('Run speed', r'^Increases run speed'),
         ('Undead', r'damage to Undead'), ('Area damage', r'Caustic Smog'),
         ('Bandage', r'^Heals \d+ damage over'), ('Poison cure', r'cured of poisons'), ('Disease cure', r'cured of diseases'), ('Bleed cure', r'cured of bleeds'),
         *[(f'{s.title()} protection', rf'absorbs \d+ {s} damage') for s in ('fire', 'shadow', 'frost', 'nature', 'arcane')],
         ('Liquor', r'gets you drunk|Smoooooth'),   # before Spirit: Kreeg's Stout Beatdown is liquor first
         ('Healthstones', r'instantly restores \d+ life'), ('Runes', r'at the cost of'),
         ('Against one kind of enemy', r'against (elementals|undead)'), ('Fire damage', r'fire damage|fire spell'),
         ('Shadow damage', r'shadow damage'), ('Spell damage', r'spell damage|damage done by magical'),
         ('Mana regeneration', r'mana (every|per) 5|mana to the caster every'), ('Critical strike', r'chance to (critically hit|get a critical hit)|critical strike chance'), ('Intellect', r'intellect'), ('Spirit', r'spirit'), ('Health regeneration', r'health every 5'), ('Stamina', r'\bstamina\b'),
         ('Fortitude (maximum health)', r'maximum health'), ('Defense (armor)', r'armor'),
         ('Mana and health', r'mana and (\d+ )?health|health and \d+ mana'), ('Mana', r'mana'), ('Health', r'health|^Heals the target'), ('Other', r'')]


BOOM = [('Grenade', r'Grenade'), ('Bomb', r'Bomb|Crystal Charge'), ('Dynamite', r'Dynamite')]


def boom_line(name):
    """an explosive's line (Grenade, Bomb, Dynamite) by its name, as an index into LINES"""
    kind = next(k for k, pat in BOOM if re.search(pat, name))
    return next(i for i, (n, _) in enumerate(LINES) if n == kind)


def line_of(text):
    return next(i for i, (_, pat) in enumerate(LINES) if re.search(pat, text, re.I))


def effect_of(group, text):
    """The use text, trimmed to what it does."""
    if group == 'food':
        m = re.search(rf'gain (\d+%? {FOOD}) for (\d+ min)', text, re.I)
        return f'{m.group(1)} for {m.group(2)}'
    t = re.sub(r'\$\?.*$', '', text)
    t = re.sub(r'\s*You can only have the effect of one flask at a time\.', '', t)
    t = re.sub(r'^While applied to target weapon it (\w)', lambda m: m.group(1).upper(), t)
    return re.sub(r'\s+', ' ', t).strip()


def get(url, path):
    if not path.exists():
        CACHE.mkdir(exist_ok=True)
        subprocess.run(['curl', '-s', '-m', '30', '-A', 'Mozilla/5.0', '-o', str(path), url], check=True)
        time.sleep(0.3)
    return path.read_text(errors='replace')


def zone(z):
    return json.loads(get(f'https://nether.wowhead.com/forever/tooltip/zone/{z}', CACHE / f'zone-{z}.json'))['name']


def wowhead(i):
    """(source, materials) from the item's Wowhead Forever XML; (None, []) when Wowhead has no source for it."""
    xml = get(f'https://www.wowhead.com/forever/item={i}&xml', CACHE / f'{i}.xml')
    m = re.search(r'<json><!\[CDATA\[(.*?)\]\]>', xml, re.S)
    if not m: return None, []
    j = json.loads('{' + m.group(1) + '}')
    src, more = j.get('source'), (j.get('sourcemore') or [{}])[0]
    if not src: return None, []
    kind = KIND.get(src[0], 'Other')
    mats = []
    if kind == 'Crafted':
        made = re.search(r'<createdBy>(.*?)</createdBy>', xml, re.S)
        mats = [{'id': int(a), 'name': n.replace('&amp;', '&').replace('&#039;', "'"), 'count': int(c)}
                for a, n, c in re.findall(r'<reagent id="(\d+)" name="([^"]*)"[^>]*count="(\d+)"', made.group(1) if made else '')]
        return {'kind': kind, 'text': SKILL.get(more.get('s'), 'Crafted'), 'link': {'type': 'spell', 'id': more['ti'], 'name': more['n']} if more.get('ti') else None, 'where': None}, mats
    link = {'type': LINK[more['t']], 'id': more['ti'], 'name': more['n']} if more.get('n') and more.get('t') in LINK else None
    where = zone(more['z']) if more.get('z') else None
    if kind == 'Drop' and not where: kind, link = 'World drop', None      # no one place: it drops all over
    return {'kind': kind, 'text': kind, 'link': link, 'where': where}, mats


def icon(i):
    """the item's icon name (e.g. inv_potion_76), from the same Wowhead XML"""
    m = re.search(r'<icon[^>]*>([^<]+)</icon>', get(f'https://www.wowhead.com/forever/item={i}&xml', CACHE / f'{i}.xml'))
    return m.group(1).strip().lower() if m else None


def main():
    from spellbook.db import scalar, conn
    conn_q = lambda sql, args: conn().execute(sql, args).fetchall()
    fx = {r['ID']: r for r in csv.DictReader(open('data/csv/ItemEffect.csv', encoding='utf-8'))}
    item_fx = {}
    for r in csv.DictReader(open('data/csv/ItemXItemEffect.csv', encoding='utf-8')): item_fx.setdefault(r['ItemID'], []).append(fx.get(r['ItemEffectID']))

    def ranged(i, text):
        """the use text with each amount that rolls in a range written as one ("Restores 1350 to 2250 mana"): the client
        keeps the middle value and a variance, the share of it the roll can move, half each way"""
        for e in item_fx.get(str(i), []):
            if not e: continue
            for base, var in conn_q('select EffectBasePointsF, Variance from SpellEffect where SpellID=? order by EffectIndex', (e['SpellID'],)):
                base, var = float(base), float(var)
                if var <= 0 or base <= 0: continue
                half_up = lambda v: int(v + 0.5 + 1e-3)   # Wildvine's top is 1499.4999…, which Wowhead shows as 1500
                lo, hi = max(1, half_up(base * (1 - var / 2))), half_up(base * (1 + var / 2))
                text = re.sub(rf'(?<!to )\b{int(base)}\b(?! to)', f'{lo} to {hi}', text, count=1)
        return text

    def cooldown(i):
        """the shared cooldown an item's use is on: the category on the item, else on its spell"""
        for e in item_fx.get(str(i), []):
            if e: return int(e['SpellCategoryID']) or int(scalar('select Category from SpellCategories where SpellID=?', (e['SpellID'],)) or 0)
        return 0

    item = {r['ID']: r for r in csv.DictReader(open('data/csv/Item.csv', encoding='utf-8'))}
    rows, unsourced = [], []
    for r in csv.DictReader(open('data/csv/ItemSparse.csv', encoding='utf-8')):
        if item.get(r['ID'], {}).get('ClassID') != '0' and int(r['ID']) not in EXTRA: continue
        x = items.item(int(r['ID']))
        if x['junk'] or items._junk(x['name']) or x['id'] in DROP: continue
        text = TEXT.get(x['id']) or ' '.join(e['text'] or '' for e in x['effects'] if e['how'].startswith('Use'))
        g = EXTRA.get(x['id']) or group_of(x, text)
        if not g or not x['reqLevel'] and g == 'restore' and x['id'] not in EXTRA: continue
        if g == 'restore':
            g = {POTION_CD: 'potion', STONE_CD: 'stone'}.get(cooldown(x['id']))
            if not g: sys.exit(f"{x['name']}: neither the potion nor the healthstone cooldown")
        if g in ('burst', 'prot') and cooldown(x['id']) != POTION_CD: sys.exit(f"{x['name']}: not on the potion cooldown")
        if x['id'] in HEALTHSTONE:
            src, mats = {'kind': 'Other', 'text': 'Conjured', 'link': {'type': 'spell', 'id': HEALTHSTONE[x['id']], 'name': 'Create Healthstone'}, 'where': None}, []
        elif x['id'] in WSTONE:
            name = 'Create Firestone' if x['id'] in FIRESTONE else 'Create Spellstone'
            src, mats = {'kind': 'Other', 'text': 'Conjured', 'link': {'type': 'spell', 'id': WSTONE[x['id']], 'name': name}, 'where': None}, []
            x['reqLevel'] = int(scalar('select SpellLevel from SpellLevels where SpellID=?', (str(WSTONE[x['id']]),)))   # ids are stored as text
        else: src, mats = wowhead(x['id'])
        if not src and x['id'] in FALLBACK: src = {'kind': 'Other', 'text': FALLBACK[x['id']], 'link': None, 'where': None}
        if not src:
            unsourced.append(x['name']); continue
        rows.append({'id': x['id'], 'name': x['name'], 'quality': x['quality'], 'req': x['reqLevel'] or None, 'ilvl': x['level'],
                     'group': g, 'line': boom_line(x['name']) if g == 'boom' else line_of(effect_of(g, text)), 'effect': ranged(x['id'], effect_of(g, text)), 'source': src, 'mats': mats,
                     'icon': icon(x['id'])})
    rows.sort(key=lambda w: (list(QUEST).index(w['id']) if w['id'] in QUEST else w['line'], w['req'] or 0, w['ilvl'], w['name']))
    for w in rows:
        del w['ilvl']
        w['line'] = QUEST.get(w['id']) or LINES[w['line']][0]
    out = {'build': BUILD.rsplit('.', 1)[0] if BUILD.count('.') > 3 else BUILD, 'pulled': datetime.date.today().isoformat(), 'items': rows}
    OUT.write_text(json.dumps(out, indent=1, ensure_ascii=False))
    by = {}
    for w in rows: by[w['group']] = by.get(w['group'], 0) + 1
    print(len(rows), 'consumables', by)
    print(len(unsourced), 'left out with no source on Wowhead:', ', '.join(sorted(set(unsourced))))


if __name__ == '__main__':
    main()
