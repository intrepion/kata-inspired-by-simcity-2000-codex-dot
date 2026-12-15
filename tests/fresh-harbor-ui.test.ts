// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { createCity } from '../src/simulation';
import { deserialize, serialize } from '../src/save';

test('a city opens without a save and a failed treasury can restart without construction', async () => {
  document.body.innerHTML = '<div id="app"></div>';
  localStorage.clear();
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  try {
    await import('../src/main');
    const el = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
    const click = (s: string) => el(s).click();
    const dialog = el<HTMLDialogElement>('#dialog');
    dialog.showModal = () => {
      dialog.open = true;
    };
    dialog.close = () => {
      dialog.open = false;
      dialog.dispatchEvent(new Event('close'));
    };
    expect(el('#notice').textContent).toMatch(/city is paused/);
    expect(document.querySelectorAll('[data-tile]')).toHaveLength(256);
    expect(localStorage.getItem('terrace-auto-v1')).toBeNull();
    const poor = createCity();
    poor.cash = 50;
    click('#import');
    el<HTMLTextAreaElement>('#save-json').value = serialize(poor);
    click('#confirm-dialog');
    expect(el('#ledger').textContent).toMatch(/fresh-start relief/);
    click('#help');
    el('#export').click();
    expect(el('#dialog-title').textContent).toMatch(/Keep your city safe/);
    click('#cancel-dialog');
    click('#step');
    const recovered = deserialize(localStorage.getItem('terrace-auto-v1')!);
    expect(recovered.cash).toBe(3000);
    expect(recovered.month).toBe(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
