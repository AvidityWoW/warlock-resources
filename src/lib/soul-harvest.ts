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

/** mana a second from Spirit in each case, under the five-second rule (the first 5 sec when you stop at the kill, all
    10 when you keep casting) and after it; rank 0 is without Soul Harvest */
export function rates(spirit: number, rank: number) {
  const per = perSec(spirit), more = boost(rank), kept = 0.5 * rank;
  return { casting: per * more * kept, stopped: [per * more * kept, per * more] as const };
}
/** mana gained by t sec after the kill, at a rate under the rule and one after it */
export const gained = ([under, after]: readonly [number, number], t: number) => under * Math.min(t, FSR) + after * Math.max(0, t - FSR);

/** total mana over the buff's 10 sec in each case: casting, not casting, and drinking (drink is the drink's 10 sec of
    mana), with Soul Harvest at rank or without it. A drink isn't held back by the five-second rule, and Soul Harvest
    raises it like Spirit. */
export function totals(spirit: number, rank: number, drink = 0) {
  const r = rates(spirit, rank), none = rates(spirit, 0);
  return {
    castSH: Math.round(r.casting * BUFF_SECS),
    idleSH: Math.round(gained(r.stopped, BUFF_SECS)),
    drinkSH: Math.round(gained(r.stopped, BUFF_SECS) + drink * boost(rank)),
    cast: 0,
    idle: Math.round(gained(none.stopped, BUFF_SECS)),
    drink: Math.round(gained(none.stopped, BUFF_SECS) + drink),
  };
}
