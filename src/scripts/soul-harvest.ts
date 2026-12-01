// Soul Harvest page: redraws the calculator and the chart from Spirit, rank, drink and Insight, kept in localStorage
// (soulharvest:v1). Insight doubles the Spirit everything uses; a drink adds its 10 sec of mana to the not-casting case.
// The chart is an SVG string, redrawn on every change and when its box changes width.
import { onPage } from '../lib/levelbar';
import { totals, phases, gain, breaks, DRAIN_SOUL, per5, drinkMana, RANKS, INSIGHT, BUFF_SECS, FSR, type Case, type Setup } from '../lib/soul-harvest';

const KEY = 'soulharvest:v1';
type Saved = { spirit: number; rank: number; drink: string; insight: number | boolean; ds: number; max: number | null };
const load = (): Partial<Saved> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
const save = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private window: fine */ } };

/** a round step for an axis: 1, 2 or 5 times a power of ten, about n of them to max */
const niceStep = (max: number, n = 4) => {
  const raw = max / n, p = 10 ** Math.floor(Math.log10(raw || 1)), f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
};
/** the shared hover box: a tooltip inside a chart's wrapper */
function hoverBox(host: HTMLElement) {
  const tip = document.createElement('div');
  tip.className = 'sh-tip';
  tip.hidden = true;
  host.append(tip);
  return {
    show(html: string, x: number, y: number) {
      tip.innerHTML = html;
      tip.hidden = false;
      const w = tip.offsetWidth, hw = host.clientWidth;
      tip.style.left = `${Math.max(0, Math.min(hw - w, x - w / 2))}px`;
      tip.style.top = `${Math.max(0, y - tip.offsetHeight - 10)}px`;
    },
    hide() { tip.hidden = true; },
  };
}

/** the chart: mana gained over the buff's 10 sec, its two halves shaded apart: the five-second rule (for those who stop
    casting at the kill), then after it. Mana comes back continuously, so each line is straight between the breaks (the
    end of the rule and of Insight). Colour is what you do (casting, or resting / drinking); solid is with Soul Harvest,
    dashed without. */
function timeline(host: HTMLElement, key: HTMLElement, o: Setup, max: number | null) {
  let series: { name: string; cls: string; dash: boolean; c: Case }[] = [
    { name: 'Casting, Soul Harvest', cls: 'sh-r2', dash: false, c: 'castSH' },
    { name: 'Casting', cls: 'sh-r2', dash: true, c: 'cast' },
    { name: 'Not casting, Soul Harvest', cls: 'sh-idle', dash: false, c: 'idleSH' },
    { name: 'Not casting', cls: 'sh-idle', dash: true, c: 'idle' },
    // drinking, once a drink is picked
    ...(o.drink ? [
      { name: 'Drinking, Soul Harvest', cls: 'sh-drink', dash: false, c: 'drinkSH' as Case },
      { name: 'Drinking', cls: 'sh-drink', dash: true, c: 'drink' as Case },
    ] : []),
  ];
  const at = (d: (typeof series)[number], t: number) => gain(d.c, 0, t, o);
  const bends = breaks(o);
  // at rank 2, casting or not gives the same with Soul Harvest: one line, not one hidden under the other
  if (bends.every((t) => Math.abs(at(series[0], t) - at(series[2], t)) < 0.5))
    series = [{ ...series[0], name: 'Soul Harvest, casting or not' }, ...series.slice(1, 2), ...series.slice(3)];
  key.innerHTML = series.map((d) => `<li><svg width="22" height="6" aria-hidden="true"><line class="sh-line ${d.cls}${d.dash ? ' sh-dash' : ''}" x1="1" x2="21" y1="3" y2="3"/></svg>${d.name}</li>`).join('');
  const W = host.clientWidth, narrow = W < 560, H = narrow ? 260 : 320;
  const m = { l: 52, r: narrow ? 14 : 240, t: 30, b: 34 };
  const yMax0 = Math.max(...series.map((d) => at(d, BUFF_SECS)), 1);
  const yStep = niceStep(yMax0), yMax = Math.ceil(yMax0 / yStep) * yStep;
  const X = (t: number) => m.l + ((W - m.l - m.r) * t) / BUFF_SECS, Y = (v: number) => H - m.b - ((H - m.t - m.b) * v) / yMax;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
  // the two halves, shaded apart: under the five-second rule (for those who stopped at the kill), then after it
  s += `<rect class="sh-band sh-band-fsr" x="${X(0)}" y="${m.t}" width="${X(FSR) - X(0)}" height="${H - m.t - m.b}"/>`;
  s += `<rect class="sh-band sh-band-free" x="${X(FSR)}" y="${m.t}" width="${X(BUFF_SECS) - X(FSR)}" height="${H - m.t - m.b}"/>`;
  s += `<text class="sh-axis sh-band-t" x="${X(FSR / 2)}" y="${m.t - 8}" text-anchor="middle">Five-second rule</text>`;
  s += `<text class="sh-axis sh-band-t" x="${X((FSR + BUFF_SECS) / 2)}" y="${m.t - 8}" text-anchor="middle">Rule over</text>`;
  // where Insight runs out, when it's up for part of the 10 sec
  if (o.insight > 0 && o.insight < BUFF_SECS) s += `<line class="sh-ins" x1="${X(o.insight)}" x2="${X(o.insight)}" y1="${m.t}" y2="${H - m.b}"/><text class="sh-axis sh-ins-t" x="${X(o.insight) + 5}" y="${m.t + 12}">Insight ends</text>`;
  for (let v = 0; v <= yMax; v += yStep) s += `<line class="sh-grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="sh-axis" x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  for (let t = 0; t <= BUFF_SECS; t += narrow ? 2 : 1) s += `<text class="sh-axis" x="${X(t)}" y="${H - m.b + 18}" text-anchor="middle">${t} sec</text>`;
  // your max mana, when given and inside the chart
  if (max && max <= yMax) s += `<line class="sh-max" x1="${m.l}" x2="${W - m.r}" y1="${Y(max)}" y2="${Y(max)}"/><text class="sh-axis sh-max-t" x="${m.l + 6}" y="${Y(max) - 5}">Max mana ${max}</text>`;
  for (const d of series) s += `<path class="sh-line ${d.cls}${d.dash ? ' sh-dash' : ''}" d="M${bends.map((t) => `${X(t)},${Y(at(d, t))}`).join('L')}"/>`;
  if (!narrow) {
    // direct labels at the right end with the total, nudged apart when they'd overlap
    const ends = series.map((d) => ({ d, y: Y(at(d, BUFF_SECS)) })).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 16) ends[i].y = ends[i - 1].y + 16;
    // and back up from the bottom when that pushed the lowest below the axis
    const floor = H - m.b - 2;
    if (ends.length && ends[ends.length - 1].y > floor) {
      ends[ends.length - 1].y = floor;
      for (let i = ends.length - 2; i >= 0; i--) if (ends[i + 1].y - ends[i].y < 16) ends[i].y = ends[i + 1].y - 16;
    }
    for (const e of ends) s += `<text class="sh-end" x="${W - m.r + 8}" y="${e.y + 4}"><tspan class="sh-end-n">+${Math.round(at(e.d, BUFF_SECS))}</tspan> ${e.d.name}</text>`;
  }
  s += `<line class="sh-cross" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" visibility="hidden"/>`;
  s += `<rect class="sh-hit" x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}"/></svg>`;
  host.innerHTML = s;
  const tip = hoverBox(host), cross = host.querySelector<SVGLineElement>('.sh-cross')!;
  host.onpointermove = (e) => {
    const px = e.clientX - host.getBoundingClientRect().left;
    if (px < m.l || px > W - m.r) { cross.setAttribute('visibility', 'hidden'); return tip.hide(); }
    const t = Math.round(((px - m.l) / (W - m.l - m.r)) * BUFF_SECS);
    cross.setAttribute('x1', String(X(t))); cross.setAttribute('x2', String(X(t))); cross.setAttribute('visibility', 'visible');
    tip.show(`<b>${t} sec</b>${series.map((d) => `<br><i class="${d.cls}${d.dash ? ' sh-dash' : ''}"></i>${d.name}: +${Math.round(at(d, t))}`).join('')}`, X(t), m.t + 50);
  };
  host.onpointerleave = () => { cross.setAttribute('visibility', 'hidden'); tip.hide(); };
}

onPage('sh', (form, signal) => {
  const $ = (id: string) => document.getElementById(id)!;
  const spi = $('sh-spi') as HTMLInputElement, dsel = $('sh-drink') as HTMLSelectElement, ds = $('sh-ds') as HTMLSelectElement, mx = $('sh-max') as HTMLInputElement, ins = $('sh-insight') as HTMLInputElement;
  const ln = $('sh-ln'), key = $('sh-key');
  const chips = [...form.querySelectorAll<HTMLButtonElement>('[data-rank]')];
  const s = load();
  let rank = Number.isInteger(s.rank) && s.rank! >= 1 && s.rank! <= RANKS ? s.rank! : RANKS;
  if (typeof s.spirit === 'number') spi.value = String(s.spirit);
  if (s.drink && dsel.querySelector(`option[value="${s.drink}"]`)) dsel.value = s.drink;
  ins.value = String(s.insight === true ? INSIGHT.secs : typeof s.insight === 'number' ? s.insight : 0);   // was a checkbox: on is all 10 sec
  if (DRAIN_SOUL.some((d) => d.rank === s.ds)) ds.value = String(s.ds);
  if (typeof s.max === 'number') mx.value = String(s.max);

  const spirit = () => { const v = parseFloat(spi.value); return Number.isFinite(v) ? Math.min(+spi.max, Math.max(0, v)) : 0; };
  /** how many of the 10 sec Insight is up for */
  const insight = () => { const v = parseFloat(ins.value); return Number.isFinite(v) ? Math.min(INSIGHT.secs, Math.max(0, v)) : 0; };
  const drink = () => {
    const o = dsel.selectedOptions[0];
    return o?.value ? { name: o.textContent!, mana: drinkMana(+o.dataset.per5!) } : null;
  };
  /** max mana, when given (blank is off) */
  const maxMana = () => { const v = parseFloat(mx.value); return Number.isFinite(v) && v > 0 ? Math.min(+mx.max, v) : null; };
  const setup = (): Setup => ({ spirit: spirit(), rank, drink: drink()?.mana ?? 0, insight: insight() });
  const charts = () => timeline(ln, key, setup(), maxMana());
  const draw = () => {
    const o = setup(), d = drink(), h = totals(o);
    $('sh-ins-note').hidden = !o.insight;
    $('sh-eff').textContent = String(per5(o.spirit * (1 + INSIGHT.pct / 100)));
    $('sh-ins-s').textContent = String(o.insight);
    $('sh-tick').textContent = String(per5(o.spirit));
    $('sh-c-sh').textContent = `+${h.castSH}`;
    $('sh-i-sh').textContent = `+${h.idleSH}`;
    $('sh-c').textContent = `+${h.cast}`;
    $('sh-i').textContent = `+${h.idle}`;
    // the drinking cards: dimmed with a nudge until a drink is picked
    for (const c of document.querySelectorAll('.sh-drinks')) c.classList.toggle('sh-off', !d);
    $('sh-d-sh').textContent = d ? `+${h.drinkSH}` : '–';
    $('sh-d').textContent = d ? `+${h.drink}` : '–';
    // each card split: the first 5 sec (under the five-second rule) and the next 5
    const ph = phases(o);
    for (const el of document.querySelectorAll<HTMLElement>('[data-split]')) {
      const k = el.dataset.split as keyof typeof ph, off = k.startsWith('drink') && !d;
      el.querySelectorAll('dd').forEach((dd, i) => { dd.textContent = off ? '–' : `+${ph[k][i]}`; });
    }
    // each card as a share of your mana bar, when max mana is given
    const max = maxMana();
    for (const el of document.querySelectorAll<HTMLElement>('[data-pct]')) {
      const k = el.dataset.pct as keyof typeof h, off = !max || (k.startsWith('drink') && !d);
      el.textContent = off ? '' : h[k] >= max! ? `More than your whole mana bar (${max})` : `${Math.round((h[k] / max!) * 100)}% of your mana`;
    }
    // Drain Soul is only cast for Soul Harvest (without it you'd finish the target another way), so its cost comes off
    // the with cards and off what Soul Harvest adds
    const cost = +ds.selectedOptions[0].dataset.cost!;
    const signed = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v)}`;
    for (const el of document.querySelectorAll<HTMLElement>('[data-net]')) {
      const k = el.dataset.net as keyof typeof h, off = k.startsWith('drink') && !d;
      const v = h[k] - cost;
      el.textContent = off ? '' : `${signed(v)} after Drain Soul`;
      el.classList.toggle('sh-neg', !off && v < 0);
    }
    const diff = (id: string, v: number | null) => { $(id).textContent = v === null ? '–' : signed(v); $(id).parentElement!.classList.toggle('sh-neg', v !== null && v < 0); };
    diff('sh-c-diff', h.castSH - cost - h.cast);
    diff('sh-i-diff', h.idleSH - cost - h.idle);
    diff('sh-d-diff', d ? h.drinkSH - cost - h.drink : null);
    for (const c of chips) c.setAttribute('aria-pressed', String(+c.dataset.rank! === rank));
    charts();
    save({ spirit: spirit(), rank, drink: dsel.value, insight: insight(), ds: +ds.value, max: maxMana() });
  };
  spi.addEventListener('input', draw, { signal });
  dsel.addEventListener('change', draw, { signal });
  ds.addEventListener('change', draw, { signal });
  mx.addEventListener('input', draw, { signal });
  ins.addEventListener('input', draw, { signal });
  for (const c of chips) c.addEventListener('click', () => { rank = +c.dataset.rank!; draw(); }, { signal });
  let w = 0;
  const ro = new ResizeObserver(() => { if (ln.clientWidth !== w) { w = ln.clientWidth; charts(); } });
  ro.observe(ln);
  signal.addEventListener('abort', () => ro.disconnect());
  draw();
});
