// "Copy image" and "Save image" buttons: a page draws a canvas, and these put it on the clipboard (to paste into Discord)
// or save it as a PNG. Used by the Coefficients and Consumes pages.

/** the published address of a page, for an image's footer, even when the image is made from a local copy */
export const siteUrl = (page: string) => {
  const url = new URL(page, new URL(import.meta.env.BASE_URL.replace(/\/?$/, '/'), import.meta.env.SITE ?? location.origin));
  return `${url.host}${url.pathname}`;
};

const blob = (cv: HTMLCanvasElement) => new Promise<Blob>((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('no image'))), 'image/png'));

// flips the button to its second label ("Copied") for a moment; a failed copy says so in that slot instead
function flash(btn: HTMLButtonElement, failed = '') {
  const b = btn.querySelector<HTMLElement>('.labels>.b')!, was = (btn.dataset.done ??= b.textContent!);
  b.textContent = failed || was;
  btn.classList.add('done');
  setTimeout(() => btn.classList.remove('done'), 1600);
}

/** wire a Copy and a Save button to `draw`, which runs once the fonts are in */
export function imageButtons(copy: HTMLButtonElement, save: HTMLButtonElement, draw: () => HTMLCanvasElement | Promise<HTMLCanvasElement>,
  file: string, signal: AbortSignal) {
  const ready = () => document.fonts.ready.then(draw);
  // Copy needs ClipboardItem (all current browsers); without it, the button is hidden and Save is the way
  if (!('ClipboardItem' in window) || !navigator.clipboard?.write) copy.hidden = true;
  copy.addEventListener('click', async () => {
    try {
      // hand the clipboard a promise, so Safari still counts it as part of the click
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': ready().then(blob) })]);
      flash(copy);
    } catch { flash(copy, 'Use Save'); }
  }, { signal });
  save.addEventListener('click', async () => {
    const url = URL.createObjectURL(await blob(await ready()));
    const a = Object.assign(document.createElement('a'), { href: url, download: file });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    flash(save);
  }, { signal });
}
