// Consumes page: a buff with several items has a menu; the row shows the item picked (the strongest until you pick), and
// the picks are kept, so the page becomes your own list. On a desktop, pointing at a menu shows its item's Wowhead
// tooltip pinned to the menu's right edge, and pointing at an option in the open list shows that one's.
import { onPage } from '../lib/levelbar';
import { ZG, ZG_NOTE } from '../data/consumes';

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
    box.innerHTML = `<img src="https://wow.zamimg.com/images/wow/icons/large/${t.icon}.jpg" alt="" width="44" height="44"><div class="cs-tip-body">${ZG.has(+id) ? `<p class="cs-tip-zg">${ZG_NOTE}</p>` : ''}${t.tooltip}</div>`;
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

onPage('cs-toc', (_, signal) => {
  const picks = readPicks();
  const tip = tooltip(signal);
  const rows = [...document.querySelectorAll<HTMLTableRowElement>('.cs-table tr[data-key]')];
  /** show a row's pick, and keep it (or forget it, back on the default) */
  const pick = (row: HTMLTableRowElement, id: string) => {
    const sel = row.querySelector('select')!, key = row.dataset.key!;
    sel.value = id;
    for (const el of row.querySelectorAll<HTMLElement>('[data-id]')) el.hidden = el.dataset.id !== id;
    row.classList.toggle('cs-zg', ZG.has(+id));
    if (id === row.dataset.best) delete picks[key]; else picks[key] = id;
  };
  const both = (row: HTMLTableRowElement, id: string) => !!row.querySelector(`option[value="${id}"][data-both]`);
  /** pick an item in a row, and keep the rows agreeing: an item that gives two buffs is in both menus, so picking it
      picks it in the other too, and picking away from it puts the other back on its default (and so on, through rows
      it changes: from the Owl to Sages in Critical strike takes Intellect back off the Owl) */
  const choose = (row: HTMLTableRowElement, id: string) => {
    const was = row.querySelector('select')!.value;
    pick(row, id);
    for (const other of rows) {
      if (other === row) continue;
      const now = other.querySelector('select')!.value;
      if (both(other, id) && now !== id) choose(other, id);
      else if (was !== id && both(other, was) && now === was) choose(other, other.dataset.best!);
    }
  };
  for (const row of rows) {
    const sel = row.querySelector('select')!, key = row.dataset.key!;
    pick(row, picks[key] && sel.querySelector(`option[value="${picks[key]}"]`) ? picks[key] : sel.value);
    let was = sel.value;   // the menu has changed by the time 'change' fires
    sel.addEventListener('change', () => {
      const id = sel.value;
      sel.value = was;
      choose(row, id);
      was = id;
      for (const r of rows) if (r !== row) r.dispatchEvent(new Event('cs-sync'));
      writePicks(picks);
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
    row.addEventListener('cs-sync', () => { was = sel.value; }, { signal });   // another row's pick changed this one
  }
  // kept picks that leave the rows out of step (a two-buff item in one of its rows only, from an older page): that row
  // goes back to its default
  for (const row of rows) {
    const id = row.querySelector('select')!.value;
    if (rows.some((o) => o !== row && both(o, id) && o.querySelector('select')!.value !== id)) {
      pick(row, row.dataset.best!);
      row.dispatchEvent(new Event('cs-sync'));
    }
  }
  writePicks(picks);
});
