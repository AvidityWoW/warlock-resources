// Soul Harvest's numbers. Mana comes back continuously in Forever (not in 2 sec ticks); a Warlock's Spirit gives
// Spirit / 8 + 6.25 a second, which is Classic's Mage and Priest formula (Spirit / 4 + 12.5 per 2 sec), not vmangos's
// Warlock one (Spirit / 5 + 15). In game, GetManaRegen() gave 28.125 a sec from Spirit at 175 Spirit and 25.75 at 156
// (out of casting, less the 3.401 while casting from MP5); the Spirit tooltip shows the same per 5 sec, rounded down.
// The buff (spell 1242853, 10 sec) has two parts: Spirit regeneration +50% per rank, and 50% per rank of it kept while
// casting (normally none for 5 sec after spending mana). MP5 isn't touched by either.
export const RANKS = 2;
export const BUFF_SECS = 10;
/** Drain Soul's ranks: the level it's trained at and its mana cost (SpellPower, from the client) */
export const DRAIN_SOUL = [
  { rank: 1, level: 10, cost: 55 },
  { rank: 2, level: 24, cost: 125 },
  { rank: 3, level: 38, cost: 210 },
  { rank: 4, level: 52, cost: 290 },
];
/** Insight, the weapon enchant's proc (spell 1299796): Spirit +100% for 10 sec; 35% on a cast, at most once in 45 sec */
export const INSIGHT = { pct: 100, secs: 10, chance: 35, every: 45 };
/** a drink's mana in the buff's 10 sec, given evenly and not stopped by the five-second rule. Soul Harvest raises it like
    Spirit regeneration (doubled at rank 2, seen in game), so it's multiplied by boost(rank) while the buff is up. */
export const drinkMana = (per5: number) => Math.round((per5 * BUFF_SECS) / 5);

/** mana a second from Spirit */
export const perSec = (spirit: number) => spirit / 8 + 6.25;
/** mana per 5 sec from Spirit, as the Spirit tooltip shows it (rounded down) */
export const per5 = (spirit: number) => Math.floor(perSec(spirit) * 5);

/** Soul Harvest's raise to regeneration: x1.5 at rank 1, x2 at rank 2 (rank 0, without it: x1) */
export const boost = (rank: number) => 1 + 0.5 * rank;

/** the five-second rule: Spirit regeneration stops for 5 sec after you spend mana. The page takes your last mana as
    spent at the kill (the Drain Soul), so if you stop there, the first 5 sec of the buff are still under it. */
export const FSR = 5;
/** the rule's end, in sec after the kill (the moment Spirit mana starts), held inside the buff's 10 sec: 5 if the Drain
    Soul was the last mana spent, less if mana was spent earlier, more if you cast again after the kill */
export const ruleEnd = (end: number) => Math.min(BUFF_SECS, Math.max(0, end));
/** when counting starts: at the kill, or at the rule's end when that was before the kill (say while wanding), so the
    Spirit mana from then on counts too */
export const countFrom = (end: number) => Math.min(0, end);
const ruleLeft = (o: Setup) => Math.min(BUFF_SECS, Math.max(0, o.fsr));

/** the six cases the page compares: casting, not casting and drinking, with Soul Harvest (SH) and without */
export type Case = 'castSH' | 'idleSH' | 'drinkSH' | 'cast' | 'idle' | 'drink';
export const CASES: Case[] = ['castSH', 'idleSH', 'drinkSH', 'cast', 'idle', 'drink'];
/** what a case is worked out from: Spirit, Soul Harvest's rank, the drink's mana over the 10 sec (0 for none), when
    Insight procced in sec after the kill (negative if before it; it then lasts 10 sec; null for none), when the five-second rule ends (ruleEnd), and when counting starts (countFrom, 0 or
    before the kill) */
export interface Setup { spirit: number; rank: number; drink: number; insight: number | null; fsr: number; from: number }

/** whether Insight is up t sec after the kill */
export const insightUp = (o: Setup, t: number) => o.insight !== null && t >= o.insight && t < o.insight + INSIGHT.secs;

/** mana a second in a case, t sec after the kill (before it, t < 0: Spirit alone, the rule over and no Soul Harvest, but
    Insight if it was up) */
export function rate(c: Case, t: number, o: Setup) {
  const per = perSec(insightUp(o, t) ? o.spirit * (1 + INSIGHT.pct / 100) : o.spirit);
  if (t < 0) return per;
  const sh = c.endsWith('SH'), rank = sh ? o.rank : 0, more = boost(rank), kept = 0.5 * rank;
  if (c.startsWith('cast')) return per * more * kept;   // under the rule the whole time
  const spirit = t < ruleLeft(o) ? per * more * kept : per * more;   // under the rule until it runs out
  return spirit + (c.startsWith('drink') ? (o.drink / BUFF_SECS) * more : 0);   // a drink isn't held back by the rule
}
/** where a rate can change: the start of counting, the kill, the end of the rule, Insight's start and end, the end of
    the buff (all inside the span counted) */
export const breaks = (o: Setup) => {
  const lo = Math.min(0, o.from), inSpan = (t: number) => Math.min(BUFF_SECS, Math.max(lo, t));
  const ins = o.insight === null ? [] : [inSpan(o.insight), inSpan(o.insight + INSIGHT.secs)];
  return [...new Set([lo, 0, ruleLeft(o), ...ins, BUFF_SECS])].sort((a, b) => a - b);
};
/** mana gained in a case between two times (the rate is flat between the breaks, so this is exact) */
export function gain(c: Case, from: number, to: number, o: Setup) {
  const pts = [from, ...breaks(o).filter((b) => b > from && b < to), to];
  let sum = 0;
  for (let i = 1; i < pts.length; i++) sum += rate(c, (pts[i - 1] + pts[i]) / 2, o) * (pts[i] - pts[i - 1]);
  return sum;
}

/** each case split in two: up to the end of the rule (or, when it ended before the kill, from then up to the kill), and
    from there to the end of the buff */
export function phases(o: Setup) {
  const f = ruleLeft(o), from = Math.min(0, o.from);
  return Object.fromEntries(CASES.map((c) => [c, [Math.round(gain(c, from, f, o)), Math.round(gain(c, f, BUFF_SECS, o))]])) as Record<Case, [number, number]>;
}
/** each case's total from the start of counting to the end of the buff (the sum of its halves, so they always add up) */
export function totals(o: Setup) {
  const p = phases(o);
  return Object.fromEntries(CASES.map((c) => [c, p[c][0] + p[c][1]])) as Record<Case, number>;
}
