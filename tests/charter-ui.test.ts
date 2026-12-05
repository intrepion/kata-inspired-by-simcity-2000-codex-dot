// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { charterCity } from './fixtures';
import { deserialize, serialize } from '../src/save';
import { analyze, id, tick } from '../src/simulation';

const query = <T extends HTMLElement = HTMLButtonElement>(selector: string) =>
  document.querySelector<T>(selector)!;

test('a restored working harbor shows live utilities and can earn and continue its charter', async () => {
  document.body.innerHTML = '<div id="app"></div>';
  localStorage.clear();
  const city = charterCity();
  while (city.stable < 2 && city.month < 18) tick(city);
  expect(city.stable).toBe(2);
  expect(analyze(city).population).toBe(240);
  localStorage.setItem('terrace-auto-v1', serialize(city));
  let frame: FrameRequestCallback | undefined;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  try {
    await import('../src/main');
    const dialog = query<HTMLDialogElement>('#dialog');
    dialog.showModal = () => {
      dialog.open = true;
    };
    dialog.close = () => {
      dialog.open = false;
      dialog.dispatchEvent(new Event('close'));
    };
    expect(query('#notice').textContent).toMatch(/Autosave restored.*paused/);
    expect(query('#charter-status').textContent).toContain('2/3 stable months');
    expect(query('#population').textContent).toBe('240');
    const svgTile = (x: number, y: number) =>
      document.querySelector<SVGGElement>(`[data-tile="${id(x, y)}"]`)!;
    const clickTile = (x: number, y: number) =>
      svgTile(x, y).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    clickTile(4, 4);
    expect(query('#inspector').textContent).toMatch(/✓ Power.*✓ Water/);
    expect(svgTile(4, 4).getAttribute('aria-label')).toMatch(/40 residents/);
    for (const [overlay, color] of [
      ['power', '#f8df86'],
      ['water', '#47bcef'],
    ]) {
      query(`[data-overlay="${overlay}"]`).click();
      expect(svgTile(2, 5).querySelector(`g[stroke="${color}"] path`)).not.toBeNull();
      expect(svgTile(4, 4).querySelector('text')?.textContent).toBe('✓');
    }
    query('[data-overlay="services"]').click();
    expect(svgTile(4, 4).querySelector('text')?.textContent).toBe('HF');
    query('[data-overlay="roads"]').click();
    expect(svgTile(4, 4).querySelector('text')?.textContent).toBe('RD');
    clickTile(10, 4);
    expect(svgTile(10, 4).getAttribute('aria-label')).toMatch(/jobs/);
    clickTile(6, 4);
    expect(query('#inspector').textContent).toMatch(/Shares coverage/);

    svgTile(6, 4).focus();
    query('#map').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(svgTile(7, 4));
    query('#fast').click();
    query('#help').click();
    frame?.(performance.now() + 1000);
    expect(dialog.open).toBe(true);
    expect(query('#charter-status').textContent).toContain('2/3 stable months');
    query('#cancel-dialog').click();
    document.dispatchEvent(new Event('visibilitychange'));
    frame?.(performance.now() + 900);
    expect(query('#dialog-title').textContent).toMatch(/A place worth staying/);
    query('#confirm-dialog').click();
    expect(deserialize(localStorage.getItem('terrace-auto-v1')!)).toMatchObject({
      won: true,
      speed: 0,
      month: city.month + 1,
    });
    expect(query('#charter-status').textContent).toMatch(/CHARTER COMPLETE/);
    expect(dialog.open).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
}, 25000);
