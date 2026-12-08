// Consumes page: "Copy image" and "Save image" draw the page as it stands, your picks, onto a canvas in the current theme,
// in the page's own layout: its three columns of cards, ending level, each card's title and note, its parts' headings, and
// a line per buff: the buff's name over the pick's icon and name, and under the pick, smaller and fainter, what the page
// shows there (its equals, next best, lesser one or the other Blasted Lands buffs). With the page title, build, the day it's made and
// site link, so it can be pasted into Discord or saved as a PNG.
import { data } from '../data/consumes';
import { SITE } from '../data/site';
import { siteUrl } from '../lib/image';

const SCALE = 2;   // draw at twice the size, so it stays sharp on high-DPI screens and when zoomed in Discord
const PAD = 28, GAP = 14, COL = 370, IN = 14, ICON = 24, SMALL = 16;
const SUPER = 26, SUPER_BLURB = 18;   // a heading over cards: its title's line, and its note's
const BUFF = 13, SUB_GAP = 11, MAIN = 30, ALT = 19, NOTE = 16, SUB = 28, ROW_PAD = 6, HEAD = 40, BLURB = 15;

/** an item as drawn: its icon (an image url), name, and the word after it in a list ("or", "and") */
type Thing = { icon: string; name: string; sep: string };
/** a line: the buff's name, the item or items shown (side by side, or one under another), what's under them, a note */
type Line = { kind: 'line'; buff: string; main: Thing[]; inline: boolean; zg: boolean; alts: { prefix: string; things: Thing[] }[]; note: string };
type Sub = { kind: 'sub'; text: string };
/** a card, or (`sup`) a heading over the cards after it, with no box (Potions) */
type Card = { title: string; blurb: string; rows: (Line | Sub)[]; sup?: boolean };

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const shown = (el: Element) => !(el as HTMLElement).hidden && !el.closest('[hidden]');
const iconIn = (el: Element) => [...el.querySelectorAll<HTMLImageElement>('.cs-icon img')].find((img) => shown(img.closest('.cs-icon')!))?.src ?? '';

/** an item element on the page (a menu's line, a Juju, a meal): its shown icon and its pick's (or own) name */
function thing(el: Element): Thing {
  const opt = el.querySelector('select')?.selectedOptions[0];
  return { icon: iconIn(el), name: opt ? text(opt) : text(el.querySelector('.cs-name')), sep: '' };
}

/** what a line shows under its pick: an "or" list of equals, or a list of items, each with the word after it */
function alts(li: Element) {
  return [...li.querySelectorAll(':scope > .cs-side > *')].filter(shown).map((el) => {
    if (el.classList.contains('cs-same')) return { prefix: 'or', things: [...el.querySelectorAll(':scope > .cs-row')].map((e): Thing => ({ icon: iconIn(e), name: text(e.querySelector('a.link')), sep: '' })) };
    const entries = el.querySelectorAll(':scope > .cs-row').length ? [...el.querySelectorAll(':scope > .cs-row')] : [el];
    return { prefix: (el as HTMLElement).dataset.prefix ?? '', things: entries.map((e): Thing => ({ icon: iconIn(e), name: text(e.querySelector('a.link')),
      sep: text([...e.querySelectorAll(':scope > span')].filter((s) => !s.classList.contains('cs-row')).at(-1)) })) };
  });
}

/** the page's columns of cards, as shown */
function read(): Card[][] {
  return [...document.querySelectorAll('.cs-col')].map((col) => [...col.querySelectorAll(':scope > .cs-super, :scope > .cs-mini')].map((card): Card => {
    const h = card.querySelector('h2')!;
    if (card.classList.contains('cs-super')) return { title: text(h), blurb: text(card.querySelector('p')), rows: [], sup: true };
    const rows = [...card.querySelectorAll<HTMLElement>('.cs-mini-list > li')].filter((li) => !li.hasAttribute('data-dupe')).map((li): Line | Sub => {
      if (li.classList.contains('cs-sub')) return { kind: 'sub', text: text(li) };
      const set = li.querySelector(':scope > .cs-set');
      const els = set ? [...set.querySelectorAll(':scope > .cs-row')]
        : li.querySelector(':scope > .cs-meals') ? [...li.querySelectorAll('.cs-meal')]
        : [...li.querySelectorAll(':scope > .cs-row')];
      return { kind: 'line', buff: text(li.querySelector('.cs-buff')), main: els.map(thing), inline: !!set, zg: li.classList.contains('cs-zg'),
        alts: alts(li), note: text(li.querySelector(':scope > .cs-note')) };
    });
    return { title: text(h.firstChild as Element) || (h.firstChild?.textContent ?? '').trim(), blurb: text(h.querySelector('.muted')), rows };
  }));
}

/** the icons, from Wowhead's image server; one that won't load (or won't allow a canvas) is left out */
const icons = new Map<string, Promise<HTMLImageElement | null>>();
const iconOf = (src: string) => {
  if (!icons.has(src)) icons.set(src, new Promise((ok) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => ok(img);
    img.onerror = () => { icons.delete(src); ok(null); };
    img.src = src;
    setTimeout(() => ok(null), 4000);
  }));
  return icons.get(src)!;
};

export async function draw(): Promise<HTMLCanvasElement> {
  const cols = read();
  const lines = cols.flat().flatMap((k) => k.rows).filter((r): r is Line => r.kind === 'line');
  const srcs = new Set(lines.flatMap((r) => [...r.main, ...r.alts.flatMap((a) => a.things)].map((t) => t.icon)).filter(Boolean));
  const imgs = new Map(await Promise.all([...srcs].map(async (s) => [s, await iconOf(s)] as const)));

  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  const c = { bg: v('--bg'), surface: v('--surface'), odd: v('--row-odd'), even: v('--row-even'), line: v('--line'), text: v('--text'),
    muted: v('--muted'), accent: v('--accent') };
  const sans = getComputedStyle(document.body).fontFamily;
  const serif = v('--title-font') || 'Georgia, serif';
  const F = { title: `700 26px ${serif}`, super: `650 19px ${sans}`, card: `600 16px ${sans}`, blurb: `400 11.5px ${sans}`, sub: `650 12px ${sans}`, buff: `700 9.5px ${sans}`,
    name: `650 14px ${sans}`, alt: `400 12px ${sans}`, note: `400 11.5px ${sans}`, foot: `400 12px ${sans}`, top: `400 13px ${sans}` };

  const m = document.createElement('canvas').getContext('2d')!;
  const width = (font: string, t: string) => { m.font = font; return m.measureText(t).width; };
  const fit = (font: string, t: string, max: number) => {
    if (width(font, t) <= max) return t;
    while (t && width(font, `${t}…`) > max) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  };
  /** words broken into lines no wider than `max` */
  const wrapText = (font: string, t: string, max: number) => {
    const out = [''];
    for (const word of t.split(' ')) {
      const next = out.at(-1) ? `${out.at(-1)} ${word}` : word;
      if (width(font, next) > max && out.at(-1)) out.push(word); else out[out.length - 1] = next;
    }
    return out;
  };
  const inner = COL - IN * 2, under = inner - ICON - 10;   // a line's width, and what's under a pick (indented to its name)

  /** what's under a pick, as lines of placed pieces: each item (icon and name, its word after it) kept whole, wrapping */
  type Piece = { x: number; t: string; icon: string; dim: boolean };
  const flow = (alts: Line['alts']) => {
    const out: Piece[][] = [];
    for (const a of alts) {
      let row: Piece[] = [], x = 0;
      const put = (w: number, p: Omit<Piece, 'x'>) => {
        if (x + w > under && row.length) { out.push(row); row = []; x = 0; }
        row.push({ ...p, x }); x += w;
      };
      if (a.prefix) put(width(F.alt, `${a.prefix} `), { t: `${a.prefix} `, icon: '', dim: true });
      a.things.forEach((t, i) => {
        const name = t.name + (a.prefix && i < a.things.length - 1 ? ',' : '');
        const w = (t.icon ? SMALL + 6 : 0) + width(F.alt, name) + (t.sep ? width(F.alt, ` ${t.sep}`) : 0) + 10;
        put(w, { t: name + (t.sep ? ` ${t.sep}` : ''), icon: t.icon, dim: false });
      });
      if (row.length) out.push(row);
    }
    return out;
  };
  /** a line's items side by side (the Jujus), wrapping */
  const across = (things: Thing[]) => {
    const out: { x: number; t: Thing }[][] = [[]];
    let x = 0;
    for (const t of things) {
      const w = ICON + 8 + width(F.name, t.name) + 18;
      if (x + w > inner && out.at(-1)!.length) { out.push([]); x = 0; }
      out.at(-1)!.push({ x, t }); x += w;
    }
    return out;
  };

  // lay out each card: its height, and each row's
  const laid = cols.map((col) => col.map((k) => {
    const blurb = k.blurb ? wrapText(F.blurb, k.blurb, inner) : [];
    const rows = k.rows.map((r, i) => {
      // a header partway down the card gets room above it, as on the page
      if (r.kind === 'sub') return { r, h: SUB + (i ? SUB_GAP : 0), under: [] as Piece[][], acrossRows: [] as ReturnType<typeof across> };
      const underRows = flow(r.alts), acrossRows = r.inline ? across(r.main) : [];
      const main = r.inline ? acrossRows.length * MAIN : r.main.length * MAIN;
      return { r, h: ROW_PAD * 2 + (r.buff ? BUFF : 0) + main + underRows.length * ALT + (r.note ? NOTE : 0), under: underRows, acrossRows };
    });
    if (k.sup) return { k, blurb: [] as string[], rows: [] as never[], head: 0, h: SUPER + SUPER_BLURB };   // the same with or without a note, so the cards under each start level
    const head = HEAD + (blurb.length ? blurb.length * BLURB + 4 : 0);
    return { k, blurb, rows, head, h: head + rows.reduce((a, r) => a + r.h, 0) };
  }));
  // the columns end level, as on the page: the last card in each takes up the rest
  const colH = laid.map((col) => col.reduce((a, k) => a + k.h, 0) + GAP * (col.length - 1));
  const tallest = Math.max(...colH);
  laid.forEach((col, i) => { if (col.length) col.at(-1)!.h += tallest - colH[i]; });

  const made = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const title = 'Warlock consumes', sub = `WoW Forever ${data.build} · Generated ${made}`;
  const TOP = PAD + 60;
  const W = PAD * 2 + COL * cols.length + GAP * (cols.length - 1), H = Math.ceil(TOP + tallest + 40);

  const cv = document.createElement('canvas');
  cv.width = W * SCALE; cv.height = H * SCALE;
  const g = cv.getContext('2d')!;
  g.scale(SCALE, SCALE);
  g.fillStyle = c.bg; g.fillRect(0, 0, W, H);
  g.textBaseline = 'middle';
  g.font = F.title; g.fillStyle = c.accent; g.fillText(title, PAD, PAD + 12);
  g.font = F.top; g.fillStyle = c.muted; g.fillText(sub, PAD, PAD + 42);

  /** an icon, cropped a little past its pale bevel, in a dark ring */
  const icon = (src: string, x: number, y: number, size: number, alpha = 1) => {
    const img = imgs.get(src);
    if (!img) return;
    g.save();
    g.globalAlpha = alpha;
    g.beginPath(); g.roundRect(x, y, size, size, size > 20 ? 5 : 4); g.clip();
    const z = size * .07;
    g.drawImage(img, x - z, y - z, size + z * 2, size + z * 2);
    g.strokeStyle = 'rgb(0 0 0 / .55)'; g.lineWidth = 2; g.stroke();
    g.restore();
  };

  laid.forEach((col, ci) => {
    const x0 = PAD + ci * (COL + GAP);
    let y = TOP;
    for (const card of col) {
      if (card.k.sup) {   // a heading over the cards after it: no box
        g.textAlign = 'left';
        g.font = F.super; g.fillStyle = c.text; g.fillText(card.k.title, x0 + 2, y + SUPER / 2);
        if (card.k.blurb) { g.font = F.blurb; g.fillStyle = c.muted; g.fillText(card.k.blurb, x0 + 2, y + SUPER + SUPER_BLURB / 2 - 2); }
        y += card.h + GAP;
        continue;
      }
      // the card: its heading band, then two-tone rows, in a rounded box
      g.save();
      g.beginPath(); g.roundRect(x0, y, COL, card.h, 10); g.clip();
      g.fillStyle = c.surface; g.fillRect(x0, y, COL, card.h);
      let ry = y + card.head, n = 0;
      for (const row of card.rows) {
        if (row.r.kind === 'line') { g.fillStyle = n++ % 2 ? c.even : c.odd; g.fillRect(x0, ry, COL, row.h); }
        else if (ry > y + card.head) { g.fillStyle = c.line; g.fillRect(x0, ry, COL, 1); }
        ry += row.h;
      }
      g.restore();
      g.strokeStyle = c.line; g.lineWidth = 1;
      g.beginPath(); g.roundRect(x0 + .5, y + .5, COL - 1, card.h - 1, 10); g.stroke();
      g.beginPath(); g.moveTo(x0, y + card.head + .5); g.lineTo(x0 + COL, y + card.head + .5); g.stroke();

      g.textAlign = 'left';
      g.font = F.card; g.fillStyle = c.text; g.fillText(card.k.title, x0 + IN, y + 21);
      card.blurb.forEach((l, i) => { g.font = F.blurb; g.fillStyle = c.muted; g.fillText(l, x0 + IN, y + 40 + i * BLURB); });

      ry = y + card.head;
      for (const row of card.rows) {
        const r = row.r;
        if (r.kind === 'sub') {
          g.font = F.sub; g.fillStyle = c.text; g.fillText(r.text, x0 + IN, ry + row.h - SUB / 2 + 2);
          ry += row.h; continue;
        }
        let ly = ry + ROW_PAD;
        if (r.buff) {
          g.font = F.buff; g.fillStyle = c.accent;
          if ('letterSpacing' in g) g.letterSpacing = '.6px';
          g.fillText(r.buff.toUpperCase(), x0 + IN, ly + BUFF / 2);
          if ('letterSpacing' in g) g.letterSpacing = '0px';
          ly += BUFF;
        }
        const dim = r.zg ? .45 : 1;   // not out until Zul'Gurub, greyed as on the page
        const drawThing = (t: Thing, x: number, max: number) => {
          icon(t.icon, x, ly + (MAIN - ICON) / 2, ICON, dim);
          g.globalAlpha = dim; g.font = F.name; g.fillStyle = c.text;
          g.fillText(fit(F.name, t.name, max - ICON - 10), x + ICON + 10, ly + MAIN / 2);
          g.globalAlpha = 1;
        };
        if (r.inline) for (const line of row.acrossRows) { for (const { x, t } of line) drawThing(t, x0 + IN + x, inner - x); ly += MAIN; }
        else for (const t of r.main) { drawThing(t, x0 + IN, inner); ly += MAIN; }
        for (const line of row.under) {
          for (const p of line) {
            let px = x0 + IN + ICON + 10 + p.x;
            if (p.icon) { icon(p.icon, px, ly + (ALT - SMALL) / 2, SMALL, .85); px += SMALL + 6; }
            g.font = F.alt; g.fillStyle = c.muted; g.fillText(p.t, px, ly + ALT / 2);
          }
          ly += ALT;
        }
        if (r.note) { g.font = F.note; g.fillStyle = c.muted; g.fillText(r.note, x0 + IN, ly + NOTE / 2); }
        ry += row.h;
      }
      y += card.h + GAP;
    }
  });

  g.font = F.foot; g.fillStyle = c.muted; g.textAlign = 'right';
  g.fillText(`${SITE} · ${siteUrl('consumes/')}`, W - PAD, H - 20);
  return cv;
}
