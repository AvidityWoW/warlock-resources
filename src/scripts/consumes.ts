// Consumes page: a buff with several items has a menu; the row shows the item picked (the strongest until you pick), and
// the picks are kept, so the page becomes your own list. On a desktop, pointing at a menu shows its item's Wowhead
// tooltip pinned to the menu's right edge, and pointing at an option in the open list shows that one's.
import { onPage } from '../lib/levelbar';

const PICKS = 'consumes:picks:v1';
const readPicks = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(PICKS) ?? '{}') ?? {}; } catch { return {}; } };
const writePicks = (p: Record<string, string>) => { try { localStorage.setItem(PICKS, JSON.stringify(p)); } catch { /* private window: fine */ } };

/** an item's Wowhead Forever tooltip (name, icon, HTML), fetched once */
type Tip = { name: string; icon: string; tooltip: string };
const tips = new Map<string, Promise<Tip | null>>();
const tipOf = (id: string) => {
  if (!tips.has(id)) tips.set(id, fetch(`https://nether.wowhead.com/forever/tooltip/item/${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return tips.get(id)!;
};
const DESKTOP = matchMedia('(hover: hover) and (pointer: fine) and (min-width: 900px)');

/** the tooltip box: a manual popover, so it's drawn above an open menu's list (also in the top layer) */
function tooltip(signal: AbortSignal) {
  const box = document.createElement('div');
  box.className = 'cs-tip';
  box.popover = 'manual';
  box.setAttribute('aria-hidden', 'true');
  document.body.append(box);
  signal.addEventListener('abort', () => box.remove());
  let want = '';
  const hide = () => { want = ''; if (box.matches(':popover-open')) box.hidePopover(); };
  const show = async (id: string, at: Element) => {
    if (!DESKTOP.matches) return;
    want = id;
    const t = await tipOf(id);
    if (want !== id || !t) return;
    box.innerHTML = `<img src="https://wow.zamimg.com/images/wow/icons/large/${t.icon}.jpg" alt="" width="44" height="44"><div class="cs-tip-body">${t.tooltip}</div>`;
    if (box.matches(':popover-open')) box.hidePopover();
    box.showPopover();   // again each time, so it stacks above a list opened since
    const r = at.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, gap = 10;
    const x = r.right + gap + w <= innerWidth - 8 ? r.right + gap : Math.max(8, r.left - gap - w);   // the right edge, or the left if no room
    box.style.left = `${x}px`;
    box.style.top = `${Math.max(8, Math.min(r.top, innerHeight - h - 8))}px`;
  };
  addEventListener('scroll', hide, { signal, passive: true });
  return { show, hide };
}

/** an item that does a whole other row's job better, by row key: picking it greys that row out (Elixir of the Phalanx
    gives 500 armor, more than any defense elixir) */
const COVERS: Record<string, { name: string; rows: string[] }> = {
  250329: { name: 'Elixir of the Phalanx', rows: ['elixir/Defense (armor)'] },
};

onPage('cs-toc', (_, signal) => {
  const picks = readPicks();
  const tip = tooltip(signal);
  const rows = [...document.querySelectorAll<HTMLTableRowElement>('.cs-table tr[data-key]')];
  /** grey out each row that a picked item covers */
  const cover = () => {
    const by = new Map<string, string>();
    for (const r of rows) { const c = COVERS[r.querySelector('select')!.value]; if (c) for (const k of c.rows) by.set(k, c.name); }
    for (const r of rows) {
      const name = by.get(r.dataset.key!);
      const cell = r.querySelector<HTMLElement>('.cs-item')!;
      r.classList.toggle('cs-covered', !!name);
      if (name) cell.dataset.coveredBy = `${name} gives more armor`; else delete cell.dataset.coveredBy;
    }
  };
  for (const row of rows) {
    const sel = row.querySelector('select')!, key = row.dataset.key!;
    const show = () => { for (const el of row.querySelectorAll<HTMLElement>('[data-id]')) el.hidden = el.dataset.id !== sel.value; };
    if (picks[key] && sel.querySelector(`option[value="${picks[key]}"]`)) sel.value = picks[key];
    show();
    sel.addEventListener('change', () => {
      if (sel.value === row.dataset.best) delete picks[key]; else picks[key] = sel.value;   // back on the default: nothing to keep
      writePicks(picks);
      show();
      cover();
      tip.hide();
    }, { signal });
    // pointing at the menu: its item; at an option in the open list: that option's
    sel.addEventListener('mouseenter', () => { if (!sel.matches(':open')) tip.show(sel.value, sel); }, { signal });
    sel.addEventListener('mouseleave', () => { if (!sel.matches(':open')) tip.hide(); }, { signal });
    for (const opt of sel.querySelectorAll('option')) {
      opt.addEventListener('mouseenter', () => tip.show(opt.value, opt), { signal });
      opt.addEventListener('mouseleave', tip.hide, { signal });
    }
    sel.addEventListener('blur', tip.hide, { signal });
  }
  cover();
});
