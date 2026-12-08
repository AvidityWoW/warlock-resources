// Typed access to consumes.json: the consumables worth a warlock's bag slot, by the buff they give, then level.
// Written by tools/consumes/gen.py from the game client (what each does) and Wowhead's Forever pages (source, materials).
import raw from './consumes.json';
import type { Source } from './gear';

export type Group = 'flask' | 'elixir' | 'burst' | 'prot' | 'potion' | 'stone' | 'oil' | 'food' | 'liquor' | 'scroll' | 'quest' | 'wstone' | 'boom' | 'sapper' | 'dummy' | 'utility' | 'aid' | 'kit';
export interface Consume {
  id: number;
  name: string;
  quality: number;
  req: number | null;
  group: Group;
  /** the buff it gives (Fortitude, Spell damage): like ones sit together under this heading */
  line: string;
  effect: string;
  /** Wowhead's icon name, e.g. inv_potion_76 */
  icon: string | null;
  source: Source;
  /** what a crafted one is made from */
  mats: { id: number; name: string; count: number }[];
}
export const data = raw as { build: string; pulled: string; items: Consume[] };

/** the page's sections, in order: [group, heading, what's in it]. Burst potions go in with the potions (see IN) */
/** the page's sections: the data's groups, plus the Winterspring Jujus (quest buffs that all stack) on their own and
    Engineering (the explosives and the sapper) */
export type Section = Group | 'juju' | 'eng';
/** which items a section shows: burst and protection potions go in with the potions (one shared cooldown), Intellect scrolls with the
    elixirs (in the Intellect menu), the Warlock's weapon stones with the oils, Stratholme Holy Water with the explosives,
    and the Jujus get their own */
export const inSection = (s: Section, c: Consume) => (s === 'juju' ? c.group === 'quest' && c.line === 'Winterspring'
  : s === 'potion' ? c.group === 'potion' || c.group === 'burst' || c.group === 'prot'
  : s === 'elixir' ? c.group === 'elixir' || c.group === 'scroll'
  : s === 'oil' ? c.group === 'oil' || c.group === 'wstone'
  : s === 'food' ? c.group === 'food' || c.group === 'liquor'
  : s === 'eng' ? c.group === 'boom' || c.group === 'sapper' || c.group === 'dummy' || c.group === 'utility'
  : s === 'quest' ? c.group === 'quest' && c.line !== 'Winterspring'
  : c.group === s);
/** what needs Zandalar Tribe reputation, so isn't out until Zul'Gurub is: what's made from the recipes Rin'wosho sells
    on Yojamba Isle (Greater Dreamless Sleep and Brilliant Mana Oil at Friendly, Major Troll's Blood and Brilliant Wizard
    Oil at Honored, Mageblood Elixir at Revered), and the Zanza buffs, which cost a Zandalar Honor Token. The page greys
    them out but still lets you pick them */
export const ZG = new Set([20002, 20748, 20004, 20749, 20007, 20079, 20080, 20081]);
export const ZG_NOTE = 'Not available until Zul\'Gurub';
/** the page's three parts, each with a card per kind in it: what adds damage, what adds it by way of mana (mana, and the
    Intellect and Spirit that give it), and what keeps you alive. [use, heading, what it means] */
export type Use = 'damage' | 'indirect' | 'defensive';
export const USES: [Use, string, string][] = [
  ['damage', 'Damage', ''],
  ['indirect', 'Indirect damage', 'Mana, and the Intellect and Spirit that give it.'],
  ['defensive', 'Defensives', ''],
];
const DAMAGE = new Set(['Area damage', 'Undead', 'Fire aura', 'Spell damage', 'Fire damage', 'Shadow damage', 'Critical strike', 'Against one kind of enemy', 'Mount Hyjal',
  'Grenade', 'Bomb', 'Dynamite', 'Sapper', 'Spellstone', 'Firestone']);
const INDIRECT = new Set(['Mana', 'Mana regeneration', 'Intellect', 'Spirit', 'Mana and health', 'Runes']);
/** items whose buff heading doesn't say which part they're in: the quest buffs and liquor that give Intellect or Spirit
    (the rest give Stamina, run speed or spell reflection, so are defensives) */
const INDIRECT_IDS = new Set([8423, 8424, 20079, 12458, 18284]);   // Cerebral Cortex Compound, Gizzard Gum, Spirit of Zanza, Juju Guile, Kreeg's Stout Beatdown
/** which part an item goes in, under a buff heading (`line`): its own, or the other buff of an item that gives two */
export const use = (c: Consume, line = c.line): Use => (line === c.line && INDIRECT_IDS.has(c.id) ? 'indirect'
  : DAMAGE.has(line) ? 'damage' : INDIRECT.has(line) ? 'indirect' : 'defensive');
/** an item's icon from Wowhead's image server */
export const iconUrl = (icon: string) => `https://wow.zamimg.com/images/wow/icons/medium/${icon}.jpg`;
export const GROUPS: [Section, string, string][] = [
  ['flask', 'Flasks', ''],
  ['elixir', 'Elixirs', ''],
  ['potion', 'Potions', 'Shared two-minute cooldown.'],
  ['stone', 'Non-potion cooldown', 'Separate cooldown from potions.'],
  ['oil', 'Weapon oils and stones', ''],
  ['food', 'Food', ''],
  ['eng', 'Engineering', ''],
  ['quest', 'Quest buffs', ''],
  ['aid', 'First aid', ''],
  ['kit', 'Upgrades', ''],
  ['juju', 'Jujus', 'Requires the [Cache of Mau\'ari](item:12384) in your bags to use.'],
];

// the amounts in a tooltip, in either order: "Intellect by 25" and "25 Intellect", or a range: "1350 to 2250 mana"
const STAT = String.raw`spell (?:fire |shadow )?damage(?: and healing)?(?: against \w+)?|damage done by magical spells and effects|Intellect(?: and Spirit)?|Spirit|Stamina|maximum health|maximum mana|armor|chance to (?:critically hit|get a critical hit)|Spell Critical chance|resistance to all schools of magic`;
const AMOUNT = new RegExp(String.raw`\b(?:(?:${STAT}) by (?:up to )?\d+%?|(?:\d+ to )?\d+%? (?:Spell Damage|Intellect|Maximum Health|Armor|Hit Chance|Critical Strike Chance|Stamina|Haste|mana(?: (?:every|per) 5 sec)?|health(?: every 5 sec)?|life|(?:fire|shadow|holy|frost|nature|arcane) damage))`, 'gi');
/** which colour an amount gets, by what it's an amount of */
const tone = (s: string) => (/crit|hit chance|haste/i.test(s) ? 'rate' : /fire/i.test(s) ? 'fire' : /shadow/i.test(s) ? 'shadow'
  : /(frost|nature|arcane) damage/i.exec(s)?.[1].toLowerCase() ?? (/spell|magical/i.test(s) ? 'sp'
  : /intellect|spirit|mana/i.test(s) ? 'mana' : 'life'));
/** a tooltip as HTML, with each amount ("spell damage by up to 35", "25 Intellect") coloured by its stat */
export const paint = (effect: string) => effect.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)
  .replace(AMOUNT, (m) => `<b class="cs-v cs-${tone(m)}">${m}</b>`);
