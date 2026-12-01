// Soul Harvest page: redraws the calculator and the chart from Spirit, rank, drink and Insight, kept in localStorage
// (soulharvest:v1). Insight doubles the Spirit everything uses; a drink adds its 10 sec of mana to the not-casting case.
// The chart is an SVG string, redrawn on every change and when its box changes width.
import { onPage } from '../lib/levelbar';
import { totals, phases, gain, breaks, insightUp, ruleEnd, countFrom, DRAIN_SOUL, per5, drinkMana, RANKS, INSIGHT, BUFF_SECS, FSR, type Case, type Setup } from '../lib/soul-harvest';

const KEY = 'soulharvest:v1';
type Saved = { spirit: number; rank: number; drink: string; insight: number | boolean | null; insightProc?: number | null; insightOn?: boolean; ds: number; max: number | null; end: number; spend?: number; fsr?: number };
const load = (): Partial<Saved> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; } };
const save = (s: Saved) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private window: fine */ } };

/** a time in sec, with a real minus sign before the kill ("−7 sec"; without the unit for the first of a range) */
const secs = (t: number, unit = true) => `${t < 0 ? '−' : ''}${Math.abs(+t.toFixed(1))}${unit ? ' sec' : ''}`;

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
    /** at x, above y; held inside the box unless free (the timer's, which may rise over the Play row) */
    show(html: string, x: number, y: number, free = false) {
      tip.innerHTML = html;
      tip.hidden = false;
      const w = tip.offsetWidth, hw = host.clientWidth;
      tip.style.left = `${Math.max(0, Math.min(hw - w, x - w / 2))}px`;
      tip.style.top = `${free ? y - tip.offsetHeight - 10 : Math.max(0, y - tip.offsetHeight - 10)}px`;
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
  const at = (d: (typeof series)[number], t: number) => gain(d.c, o.from, t, o);
  const bends = breaks(o);
  // at rank 2, casting or not gives the same with Soul Harvest: one line, not one hidden under the other
  if (bends.every((t) => Math.abs(at(series[0], t) - at(series[2], t)) < 0.5))
    series = [{ ...series[0], name: 'Soul Harvest, casting or not' }, ...series.slice(1, 2), ...series.slice(3)];
  key.innerHTML = series.map((d) => `<li><svg width="22" height="6" aria-hidden="true"><line class="sh-line ${d.cls}${d.dash ? ' sh-dash' : ''}" x1="1" x2="21" y1="3" y2="3"/></svg>${d.name}</li>`).join('');
  const W = host.clientWidth, narrow = W < 560, H = narrow ? 260 : 320;
  const m = { l: 52, r: narrow ? 14 : 240, t: 30, b: 34 };
  const yMax0 = Math.max(...series.map((d) => at(d, BUFF_SECS)), 1);
  const yStep = niceStep(yMax0), yMax = Math.ceil(yMax0 / yStep) * yStep;
  const span = BUFF_SECS - o.from, X = (t: number) => m.l + ((W - m.l - m.r) * (t - o.from)) / span, Y = (v: number) => H - m.b - ((H - m.t - m.b) * v) / yMax;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
  // the two halves, shaded apart: under the five-second rule (for those who stopped at the kill), then after it
  const f = Math.min(BUFF_SECS, Math.max(0, o.fsr));
  // before the kill, when counting starts there (the rule ran out before it): Spirit alone, marked off at the kill
  if (o.from < 0) s += `<rect class="sh-band sh-band-pre" x="${X(o.from)}" y="${m.t}" width="${X(0) - X(o.from)}" height="${H - m.t - m.b}"/>`
    + `<text class="sh-axis sh-band-t" x="${X(o.from / 2)}" y="${m.t - 8}" text-anchor="middle">${X(0) - X(o.from) > 90 ? 'Before the kill' : 'Before'}</text>`;
  if (f > 0) s += `<rect class="sh-band sh-band-fsr" x="${X(0)}" y="${m.t}" width="${X(f) - X(0)}" height="${H - m.t - m.b}"/>`;
  s += `<rect class="sh-band sh-band-free" x="${X(f)}" y="${m.t}" width="${X(BUFF_SECS) - X(f)}" height="${H - m.t - m.b}"/>`;
  // the band's name, when it's wide enough to hold it
  if (X(f) - X(0) > 100) s += `<text class="sh-axis sh-band-t" x="${X(f / 2)}" y="${m.t - 8}" text-anchor="middle">Five-second rule</text>`;
  else if (f > 0) s += `<text class="sh-axis sh-band-t" x="${X(0)}" y="${m.t - 8}">Rule</text>`;
  s += `<text class="sh-axis sh-band-t" x="${X((f + BUFF_SECS) / 2)}" y="${m.t - 8}" text-anchor="middle">Rule over</text>`;
  // the kill, at 0 sec, always marked (drawn over the bands)
  s += `<line class="sh-kill" x1="${X(0)}" x2="${X(0)}" y1="${m.t}" y2="${H - m.b}"/><text class="sh-axis sh-kill-t" x="${X(0) + 5}" y="${m.t + 12}">Kill</text>`;
  // where Insight procs and runs out, when inside the span
  const iEnd = o.insight === null ? NaN : o.insight + INSIGHT.secs;
  if (o.insight !== null && o.insight > o.from && o.insight < BUFF_SECS) s += `<line class="sh-ins" x1="${X(o.insight)}" x2="${X(o.insight)}" y1="${m.t}" y2="${H - m.b}"/><text class="sh-axis sh-ins-t" x="${X(o.insight) + 5}" y="${m.t + 28}">Insight procs</text>`;
  if (iEnd > o.from && iEnd < BUFF_SECS) s += `<line class="sh-ins" x1="${X(iEnd)}" x2="${X(iEnd)}" y1="${m.t}" y2="${H - m.b}"/><text class="sh-axis sh-ins-t" x="${X(iEnd) + 5}" y="${m.t + 28}">Insight ends</text>`;
  for (let v = 0; v <= yMax; v += yStep) s += `<line class="sh-grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/><text class="sh-axis" x="${m.l - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
  const tStep = Math.max(1, niceStep(span, narrow ? 5 : 10));
  for (let t = Math.ceil(o.from / tStep) * tStep; t <= BUFF_SECS; t += tStep) s += `<text class="sh-axis" x="${X(t)}" y="${H - m.b + 18}" text-anchor="middle">${secs(t)}</text>`;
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
    const t = Math.round(o.from + ((px - m.l) / (W - m.l - m.r)) * span);
    cross.setAttribute('x1', String(X(t))); cross.setAttribute('x2', String(X(t))); cross.setAttribute('visibility', 'visible');
    tip.show(`<b>${secs(t)}</b>${series.map((d) => `<br><i class="${d.cls}${d.dash ? ' sh-dash' : ''}"></i>${d.name}: +${Math.round(at(d, t))}`).join('')}`, X(t), m.t + 50);
  };
  host.onpointerleave = () => { cross.setAttribute('visibility', 'hidden'); tip.hide(); };
}

/** the mana bars: one per case, filled to what it has gained by t sec (the end of the 10 sec unless playing). Full is your
    max mana when given, otherwise the most any bar reaches. */
function bars(host: HTMLElement, o: Setup, max: number | null, t: number) {
  const groups: { name: string; cls: string; cases: [Case, Case] }[] = [
    { name: 'Casting', cls: 'sh-r2', cases: ['castSH', 'cast'] },
    { name: 'Not casting', cls: 'sh-idle', cases: ['idleSH', 'idle'] },
    ...(o.drink ? [{ name: 'Drinking', cls: 'sh-drink', cases: ['drinkSH', 'drink'] as [Case, Case] }] : []),
  ];
  const full = max ?? Math.max(1, ...groups.flatMap((g) => g.cases.map((c) => gain(c, o.from, BUFF_SECS, o))));
  // built once per set of groups, then only the widths and numbers change, so it can redraw every frame
  const sig = groups.map((g) => g.name).join('|');
  if (host.dataset.sig !== sig) {
    host.dataset.sig = sig;
    host.innerHTML = groups.map((g) => `<div class="sh-bar-g"><p class="sh-bar-h">${g.name}</p>${g.cases.map((c, i) => `
      <div class="sh-bar-row"><span class="sh-bar-l">${i ? 'Without' : 'With'} Soul Harvest</span>
        <span class="sh-bar-track"><span class="sh-bar-fill ${g.cls}${i ? ' sh-bar-without' : ''}" data-c="${c}"></span><span class="sh-bar-kill" data-k="${c}" title="At the kill"></span></span>
        <span class="sh-bar-n" data-n="${c}"></span></div>`).join('')}</div>`).join('');
  }
  for (const el of host.querySelectorAll<HTMLElement>('[data-c]')) {
    const v = gain(el.dataset.c as Case, o.from, Math.max(o.from, t), o);
    el.style.width = `${Math.min(100, (v / full) * 100)}%`;
    el.classList.toggle('sh-bar-cap', !!max && v >= max);
    // what the bar had at the kill, when counting started before it
    const k = host.querySelector<HTMLElement>(`[data-k="${el.dataset.c}"]`)!;
    k.hidden = o.from >= 0;
    k.style.left = `${Math.min(100, (gain(el.dataset.c as Case, o.from, 0, o) / full) * 100)}%`;
    host.querySelector<HTMLElement>(`[data-n="${el.dataset.c}"]`)!.textContent = `+${Math.round(v)}${max ? ` / ${max}` : ''}`;
  }
}

/** the timer bar, in line with the mana bars below: from where counting starts to the end of the buff, the rule and
    Insight shaded, a line at the kill (0 sec), and the play's position */
function timer(host: HTMLElement, o: Setup, t: number) {
  const span = BUFF_SECS - o.from, P = (x: number) => `${((x - o.from) / span) * 100}%`;
  const f = Math.max(0, o.fsr), inSpan = (x: number) => Math.min(BUFF_SECS, Math.max(o.from, x));
  const i0 = o.insight === null ? 0 : inSpan(o.insight), i1 = o.insight === null ? 0 : inSpan(o.insight + INSIGHT.secs);
  const sig = [o.from, f, i0, i1].join('|');
  // drawn into its own box, so a tooltip kept beside it in host survives a redraw
  let box = host.querySelector<HTMLElement>(':scope>.sh-timer-in');
  if (!box) { box = document.createElement('span'); box.className = 'sh-timer-in'; host.prepend(box); }
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig;
    box.innerHTML = `<span class="sh-timer-track">
        ${o.from < 0 ? `<span class="sh-t-pre" style="left:0;width:${P(0)}"></span>` : ''}
        ${f > 0 ? `<span class="sh-t-fsr" style="left:${P(0)};width:calc(${P(f)} - ${P(0)})"></span>` : ''}
        ${i1 > i0 ? `<span class="sh-t-ins" style="left:${P(i0)};width:calc(${P(i1)} - ${P(i0)})"></span>` : ''}
        <span class="sh-t-kill" style="left:${P(0)}"><b>Kill</b></span>
        <span class="sh-t-head"></span>
        <span class="sh-t-hover" hidden></span>
      </span>
      <span class="sh-timer-ends"><span>${secs(o.from)}</span><span>${secs(BUFF_SECS)}</span></span>`;
  }
  host.querySelector<HTMLElement>('.sh-t-head')!.style.left = P(t);
}

/** whether Insight is up at any point in the span counted */
const insightInSpan = (o: Setup) => o.insight !== null && o.insight + INSIGHT.secs > o.from && o.insight < BUFF_SECS;

onPage('sh', (form, signal) => {
  const $ = (id: string) => document.getElementById(id)!;
  const spendIn = $('sh-spend') as HTMLInputElement;
  const spi = $('sh-spi') as HTMLInputElement, dsel = $('sh-drink') as HTMLSelectElement, ds = $('sh-ds') as HTMLSelectElement, mx = $('sh-max') as HTMLInputElement, ins = $('sh-insight') as HTMLInputElement;
  const ln = $('sh-ln'), key = $('sh-key');
  const chips = [...form.querySelectorAll<HTMLButtonElement>('[data-rank]')];
  const s = load();
  let rank = Number.isInteger(s.rank) && s.rank! >= 1 && s.rank! <= RANKS ? s.rank! : RANKS;
  if (typeof s.spirit === 'number') spi.value = String(s.spirit);
  if (s.drink && dsel.querySelector(`option[value="${s.drink}"]`)) dsel.value = s.drink;
  // Insight's proc time (blank: off). Earlier versions kept the sec of it left at the kill (a checkbox before that: all
  // 10), which is a proc that many sec less than 10 before the kill
  const left = s.insight === true ? INSIGHT.secs : typeof s.insight === 'number' && s.insight > 0 ? s.insight : null;
  const proc = 'insightProc' in s ? s.insightProc : left === null ? null : left - INSIGHT.secs;
  ins.value = typeof proc === 'number' ? String(proc) : '';
  // the on/off box: off keeps the proc time for when it's back on; an older save is on when it has a time
  const insOn = $('sh-ins-on') as HTMLInputElement;
  insOn.checked = typeof s.insightOn === 'boolean' ? s.insightOn && ins.value !== '' : ins.value !== '';
  if (DRAIN_SOUL.some((d) => d.rank === s.ds)) ds.value = String(s.ds);
  if (typeof s.max === 'number') mx.value = String(s.max);
  // earlier versions kept when mana was last spent (the rule ends 5 sec later), or how much of the rule was left
  const was = typeof s.end === 'number' ? s.end : typeof s.spend === 'number' ? s.spend + FSR : s.fsr;
  if (typeof was === 'number') spendIn.value = String(was);

  const spirit = () => { const v = parseFloat(spi.value); return Number.isFinite(v) ? Math.min(+spi.max, Math.max(0, v)) : 0; };
  /** how many of the 10 sec Insight is up for */
  const insight = () => { const v = parseFloat(ins.value); return insOn.checked && Number.isFinite(v) ? Math.min(+ins.max, Math.max(+ins.min, v)) : null; };
  const drink = () => {
    const o = dsel.selectedOptions[0];
    return o?.value ? { name: o.textContent!, mana: drinkMana(+o.dataset.per5!) } : null;
  };
  /** max mana, when given (blank is off) */
  const maxMana = () => { const v = parseFloat(mx.value); return Number.isFinite(v) && v > 0 ? Math.min(+mx.max, v) : null; };
  /** when the rule ends and mana starts, in sec after the kill (negative before it, as far back as the box goes: wanding
      a while first; a cleared box is the default, 5 sec after the kill) */
  const end = () => { const v = parseFloat(spendIn.value); return Number.isFinite(v) ? Math.min(+spendIn.max, Math.max(+spendIn.min, v)) : FSR; };
  spendIn.addEventListener('change', () => { if (spendIn.value === '') { spendIn.value = String(FSR); spendIn.dispatchEvent(new Event('input', { bubbles: true })); } }, { signal });
  const fsr = () => ruleEnd(end());
  const from = () => countFrom(end());
  const setup = (): Setup => ({ spirit: spirit(), rank, drink: drink()?.mana ?? 0, insight: insight(), fsr: fsr(), from: from() });
  const charts = () => { timeline(ln, key, setup(), maxMana()); frame(); };
  // the mana bars: at the end of the 10 sec, or where the play has got to
  const barsEl = $('sh-bars'), timerEl = $('sh-timer'), play = $('sh-play') as HTMLButtonElement, clock = $('sh-clock'), fsrFlag = $('sh-flag-fsr'), insFlag = $('sh-flag-ins'), preFlag = $('sh-flag-pre');
  // the time shown: playing (from where play started, in real time), or held where it was paused or dragged to; it starts
  // at the end, so the bars open on the 10 sec totals
  let playing = false, base = 0, t0 = 0, cur: number = BUFF_SECS, raf = 0;
  const hold = (t: number) => Math.min(BUFF_SECS, Math.max(from(), Math.round(t * 10) / 10));   // in the span, to 0.1 sec
  const now = () => (playing ? Math.min(BUFF_SECS, base + (performance.now() - t0) / 1000) : hold(cur));
  function frame() {
    const t = now(), o = setup();
    bars(barsEl, o, maxMana(), t);
    timer(timerEl, o, t);
    clock.textContent = `${t < 0 ? '−' : ''}${Math.abs(t).toFixed(1)} sec`;
    timerEl.setAttribute('aria-valuemin', String(o.from));
    timerEl.setAttribute('aria-valuenow', t.toFixed(1));
    timerEl.setAttribute('aria-valuetext', clock.textContent);
    fsrFlag.classList.toggle('on', t >= 0 && t < o.fsr);
    preFlag.hidden = o.from >= 0;
    preFlag.classList.toggle('on', t < 0);
    // Insight's tag, while it's up anywhere in the span
    insFlag.hidden = !insightInSpan(o);
    insFlag.classList.toggle('on', insightUp(o, t));
    if (playing && t >= BUFF_SECS) { playing = false; cur = BUFF_SECS; }
    play.textContent = playing ? 'Pause' : t >= BUFF_SECS ? `Play the ${BUFF_SECS - o.from} sec` : 'Play';
    play.setAttribute('aria-pressed', String(playing));
    if (playing) raf = requestAnimationFrame(frame);
  }
  /** stop playing and hold a time (dragging, the keyboard, or Pause) */
  const pause = (t = now()) => { cancelAnimationFrame(raf); playing = false; cur = hold(t); frame(); };
  play.addEventListener('click', () => {
    if (playing) return pause();
    cancelAnimationFrame(raf);
    base = now() >= BUFF_SECS ? from() : now();   // from the start again once it's played through
    t0 = performance.now();
    playing = true;
    frame();
  }, { signal });
  // drag along the timer bar to pick a time, in 0.1 sec steps
  const timeAt = (x: number) => {
    const r = timerEl.querySelector('.sh-timer-track')!.getBoundingClientRect(), span = BUFF_SECS - from();
    return from() + Math.min(1, Math.max(0, (x - r.left) / r.width)) * span;
  };
  timerEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    timerEl.setPointerCapture(e.pointerId);
    timerEl.focus();
    pause(timeAt(e.clientX));
  }, { signal });
  // pointing at the timer bar (not dragging): every bar's mana at that time, in a tooltip, with a line where you point
  const timerTip = hoverBox(timerEl);
  const peek = (x: number) => {
    const t = hold(timeAt(x)), o = setup(), line = timerEl.querySelector<HTMLElement>('.sh-t-hover')!;
    const rows: [string, string, Case, Case][] = [['Casting', 'sh-r2', 'castSH', 'cast'], ['Not casting', 'sh-idle', 'idleSH', 'idle'],
      ...(o.drink ? [['Drinking', 'sh-drink', 'drinkSH', 'drink'] as [string, string, Case, Case]] : [])];
    // with Soul Harvest is net of the Drain Soul cast for it (without it you'd finish the target another way)
    const cost = +ds.selectedOptions[0].dataset.cost!;
    const v = (c: Case) => { const n = Math.round(gain(c, o.from, t, o)) - (c.endsWith('SH') ? cost : 0); return `${n < 0 ? '−' : '+'}${Math.abs(n)}`; };
    line.hidden = false;
    line.style.left = `${((t - o.from) / (BUFF_SECS - o.from)) * 100}%`;
    const track = timerEl.querySelector('.sh-timer-track')!.getBoundingClientRect(), box = timerEl.getBoundingClientRect();
    timerTip.show(`<b>${secs(t)}</b> <span class="muted">with Soul Harvest, after Drain Soul (${cost}) / without</span>${rows.map(([n, cls, a, b]) =>
      `<br><i class="${cls}"></i>${n}: ${v(a)} / ${v(b)}`).join('')}`, x - box.left, track.top - box.top - 14, true);
  };
  const unpeek = () => { timerTip.hide(); timerEl.querySelector<HTMLElement>('.sh-t-hover')!.hidden = true; };
  timerEl.addEventListener('pointermove', (e) => {
    if (timerEl.hasPointerCapture(e.pointerId)) pause(timeAt(e.clientX));
    if (e.pointerType === 'mouse') peek(e.clientX);
  }, { signal });
  timerEl.addEventListener('pointerleave', unpeek, { signal });
  timerEl.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 1 : 0.1;
    const to = { ArrowLeft: now() - step, ArrowDown: now() - step, ArrowRight: now() + step, ArrowUp: now() + step, Home: from(), End: BUFF_SECS }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    pause(to);
  }, { signal });
  signal.addEventListener('abort', () => cancelAnimationFrame(raf));
  const draw = () => {
    const o = setup(), d = drink(), h = totals(o);
    $('sh-ins-note').hidden = !insightInSpan(o);
    $('sh-eff').textContent = String(per5(o.spirit * (1 + INSIGHT.pct / 100)));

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
    // the halves follow the rule: from the start of counting to where the rule ends (or to the kill, when it ended
    // before), then to the end of the buff; one box when either is empty
    const cut = Math.max(0, o.fsr);
    for (const dt of document.querySelectorAll<HTMLElement>('[data-half]')) {
      dt.textContent = dt.dataset.half === '0' ? `${secs(o.from, false)}–${secs(cut)}` : `${secs(cut, false)}–${secs(BUFF_SECS)}`;
      if (dt.dataset.half === '0') dt.title = o.from < 0 ? 'Before the kill' : 'During the five-second rule';
    }
    for (const el of document.querySelectorAll<HTMLElement>('.sh-split')) {
      el.classList.toggle('sh-one', cut === o.from);
      el.classList.toggle('sh-one-b', o.fsr === BUFF_SECS);
    }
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
    save({ spirit: spirit(), rank, drink: dsel.value, insight: null, insightProc: ins.value === '' ? null : +ins.value, insightOn: insOn.checked, ds: +ds.value, max: maxMana(), end: end() });
  };
  spi.addEventListener('input', draw, { signal });
  dsel.addEventListener('change', draw, { signal });
  ds.addEventListener('change', draw, { signal });
  mx.addEventListener('input', draw, { signal });
  // a time typed or stepped turns Insight on (off when the box is cleared); ticking it on with no time starts at the kill
  ins.addEventListener('input', () => { insOn.checked = ins.value !== ''; paintIns(); draw(); }, { signal });
  insOn.addEventListener('change', () => { if (insOn.checked && ins.value === '') ins.value = ins.dataset.start ?? '0'; paintIns(); draw(); }, { signal });
  const paintIns = () => ins.closest('[data-stepper]')!.classList.toggle('sh-dim', !insOn.checked);
  paintIns();
  spendIn.addEventListener('input', draw, { signal });
  for (const c of chips) c.addEventListener('click', () => { rank = +c.dataset.rank!; draw(); }, { signal });
  let w = 0;
  const ro = new ResizeObserver(() => { if (ln.clientWidth !== w) { w = ln.clientWidth; charts(); } });
  ro.observe(ln);
  signal.addEventListener('abort', () => ro.disconnect());
  draw();
});
