// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { createCity, id, terrainAt } from '../src/simulation';
import { deserialize, serialize } from '../src/save';

const el = <T extends HTMLElement = HTMLButtonElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const text = (selector: string) => el(selector).textContent ?? '';
const click = (selector: string) => el(selector).click();
const auto = () => deserialize(localStorage.getItem('terrace-auto-v1')!);
const key = (target: EventTarget, key: string, code = '', extra: KeyboardEventInit = {}) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, ...extra }),
  );
const tile = (x: number, y: number) => document.querySelector(`[data-tile="${id(x, y)}"]`)!;

test('workbench draws city layers and keeps road painting, monthly controls, and saves consistent', async () => {
  document.body.innerHTML = '<div id="app"></div>';
  localStorage.clear();
  localStorage.setItem('terrace-auto-v1', '{damaged');
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  const scroll = vi.fn();
  vi.stubGlobal('scrollIntoView', scroll);
  const scrollDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: scroll, configurable: true });
  try {
    await import('../src/main');
    const dialog = el<HTMLDialogElement>('#dialog');
    dialog.showModal = () => {
      dialog.open = true;
    };
    dialog.close = () => {
      dialog.open = false;
      dialog.dispatchEvent(new Event('close'));
    };
    expect(text('#notice')).toMatch(/fresh city/i);
    expect(document.querySelectorAll('[data-tile]')).toHaveLength(256);
    click('#load');
    expect(text('#notice')).toMatch(/No manual save/);

    for (const overlay of ['roads', 'power', 'water', 'services', 'pollution', 'city']) {
      click(`[data-overlay="${overlay}"]`);
      expect(el(`[data-overlay="${overlay}"]`).getAttribute('aria-pressed')).toBe('true');
      expect(document.querySelectorAll('[data-overlay][aria-pressed="true"]')).toHaveLength(1);
    }

    const land = Array.from({ length: 256 }, (_, i) => [i % 16, Math.floor(i / 16)] as const)
      .filter(([x, y]) => terrainAt(x, y) === 'land')
      .slice(0, 5);
    const [a, b, c, d] = land;
    const pointer = (selector: Element, name: string, pointerType = 'mouse', button = 0) => {
      const e = new MouseEvent(name, { bubbles: true, button });
      Object.defineProperty(e, 'pointerType', { value: pointerType });
      selector.dispatchEvent(e);
    };
    click('[data-tool="road"]');
    pointer(tile(...a), 'pointerdown', 'mouse', 1);
    expect(localStorage.getItem('terrace-auto-v1')).toBe('{damaged');
    pointer(tile(...a), 'pointerdown');
    pointer(tile(...a), 'pointerover');
    pointer(tile(...b), 'pointerover');
    window.dispatchEvent(new Event('pointercancel'));
    pointer(tile(...c), 'pointerover');
    expect(auto().tiles[id(...a)].kind).toBe('road');
    expect(auto().tiles[id(...b)].kind).toBe('road');
    expect(auto().tiles[id(...c)].kind).toBe('empty');
    pointer(tile(...c), 'pointerdown', 'touch');
    pointer(tile(...d), 'pointerover');
    expect(auto().tiles[id(...c)].kind).toBe('road');
    expect(auto().tiles[id(...d)].kind).toBe('empty');
    window.dispatchEvent(new Event('pointerup'));

    const choose = ([x, y]: readonly [number, number]) => {
      el<HTMLInputElement>('#column').value = String(x + 1);
      el<HTMLInputElement>('#row').value = String(y + 1);
      click('#locate');
    };
    el<HTMLInputElement>('#column').value = '17';
    click('#locate');
    expect(text('#notice')).toContain('1 to 16');
    choose(a);
    expect(scroll).toHaveBeenCalledOnce();
    key(document.body, 'w');
    expect(el('[data-overlay="power"]').getAttribute('aria-pressed')).toBe('true');
    click('#apply');
    key(document.body, 'P');
    expect(el('[data-overlay="water"]').getAttribute('aria-pressed')).toBe('true');
    key(el('#map'), 'Enter');
    expect(auto().tiles[id(...a)]).toMatchObject({ kind: 'road', wire: true, pipe: true });
    click('[data-tool="remove-wire"]');
    click('#apply');
    expect(auto().tiles[id(...a)]).toMatchObject({ kind: 'road', wire: false, pipe: true });
    click('#apply');
    expect(text('#notice')).toMatch(/No .* here/);
    click('[data-tool="bulldoze"]');
    click('#apply');
    expect(text('#dialog-title')).toMatch(/Remove this road/);
    click('#cancel-dialog');
    expect(auto().tiles[id(...a)].kind).toBe('road');
    click('#apply');
    click('#confirm-dialog');
    expect(auto().tiles[id(...a)]).toMatchObject({ kind: 'empty', pipe: true });
    click('#apply');
    expect(text('#notice')).toMatch(/Nothing to remove/);
    click('[data-tool="remove-pipe"]');
    click('#apply');
    expect(auto().tiles[id(...a)].pipe).toBe(false);
    key(document.body, 'i');
    expect(el('[data-tool="inspect"]').getAttribute('aria-pressed')).toBe('true');
    const before = el<HTMLInputElement>('#column').value;
    key(el('#map'), 'ArrowRight');
    expect(el<HTMLInputElement>('#column').value).toBe(String(Number(before) + 1));
    key(el<HTMLInputElement>('#column'), 'W');
    expect(el('[data-tool="inspect"]').getAttribute('aria-pressed')).toBe('true');
    for (let i = 0; i < 6; i++) click('#zoom-in');
    expect(text('#zoom-label')).toBe('175%');
    for (let i = 0; i < 8; i++) click('#zoom-out');
    expect(text('#zoom-label')).toBe('75%');

    el<HTMLInputElement>('#tax').value = '12';
    el<HTMLInputElement>('#tax').dispatchEvent(new Event('input'));
    expect(auto().tax).toBe(12);
    click('#step');
    expect(auto().month).toBe(1);
    click('#save');
    click('#fast');
    click('#step');
    expect(auto().month).toBe(1);
    click('#pause');
    click('#step');
    expect(auto().month).toBe(2);
    click('#load');
    click('#confirm-dialog');
    expect(auto()).toMatchObject({ month: 1, speed: 0 });
    click('#export');
    expect(deserialize(el<HTMLTextAreaElement>('#export-json').value)).toEqual(auto());
    click('#cancel-dialog');
    click('#import');
    el<HTMLTextAreaElement>('#save-json').value = '{broken';
    click('#confirm-dialog');
    expect(text('#notice')).toMatch(/damaged/);
    expect(auto().month).toBe(1);
    const fresh = createCity();
    fresh.tax = 15;
    click('#import');
    el<HTMLTextAreaElement>('#save-json').value = serialize(fresh);
    click('#confirm-dialog');
    expect(auto()).toMatchObject({ month: 0, tax: 15, speed: 0 });
    click('#help');
    expect(text('#dialog-title')).toMatch(/Build a harbor/);
    click('#confirm-dialog');
    click('#restart');
    click('#confirm-dialog');
    expect(auto()).toEqual(createCity());
  } finally {
    if (scrollDescriptor)
      Object.defineProperty(Element.prototype, 'scrollIntoView', scrollDescriptor);
    else Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    vi.unstubAllGlobals();
  }
}, 25000);
