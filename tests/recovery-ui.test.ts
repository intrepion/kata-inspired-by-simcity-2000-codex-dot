// @vitest-environment jsdom
import { expect, test, vi } from 'vitest';
import { createCity, id, place, terrainAt } from '../src/simulation';
import { deserialize, serialize } from '../src/save';
import { charterCity, settle } from './fixtures';
import { tick } from '../src/simulation';

const el = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const click = (selector: string) => el(selector).click();
const text = (selector: string) => el(selector).textContent ?? '';
const state = () => deserialize(localStorage.getItem('terrace-auto-v1')!);
const key = (target: EventTarget, key: string, code = '') =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }),
  );

test('recovery grant, active-month controls and file transfers preserve city state on failure', async () => {
  document.body.innerHTML = '<div id="app"></div>';
  localStorage.clear();
  const ref = createCity();
  place(ref, 5, 5, 'road');
  ref.cash = -100;
  localStorage.setItem('terrace-auto-v1', serialize(ref));
  let frame: FrameRequestCallback;
  let now = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  const perf = vi.spyOn(performance, 'now').mockImplementation(() => now);
  const scroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
  Object.defineProperty(Element.prototype, 'scrollIntoView', {
    value: vi.fn(),
    configurable: true,
  });
  const url = URL;
  const make = vi.fn(() => 'blob:local-export');
  const revoke = vi.fn();
  vi.stubGlobal(
    'URL',
    class extends url {
      static createObjectURL = make;
      static revokeObjectURL = revoke;
    },
  );
  let exported: HTMLAnchorElement | undefined;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    exported = this;
  });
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
    expect(text('#ledger')).toMatch(/Treasury is in debt/);
    click('#rescue');
    expect(state().cash).toBe(2900);
    expect(text('#rescue')).toMatch(/already used/);
    el('#rescue').onclick?.(new PointerEvent('click'));
    expect(state().cash).toBe(2900);

    const column = el<HTMLInputElement>('#column'),
      row = el<HTMLInputElement>('#row');
    const select = (x: number, y: number) => {
      column.value = String(x + 1);
      row.value = String(y + 1);
      click('#locate');
    };
    for (const terrain of ['river', 'rock']) {
      const i = ref.tiles.findIndex((t) => t.terrain === terrain);
      select(i % 16, Math.floor(i / 16));
      expect(text('#inspector')).toMatch(
        terrain === 'river' ? /Protected river.*Pumps belong/s : /Rocky ridge.*ridge is part/s,
      );
      key(document.body, 'w');
      click('#apply');
      expect(state().tiles[i].wire).toBe(false);
    }
    key(document.body, 'b');
    expect(el('[data-tool="bulldoze"]').getAttribute('aria-pressed')).toBe('true');
    key(document.body, '1');
    expect(el('[data-tool="road"]').getAttribute('aria-pressed')).toBe('true');
    const beforeInvalid = state();
    click('#apply');
    expect(state()).toEqual(beforeInvalid);
    select(13, 12);
    click('[data-tool="residential"]');
    click('#apply');
    const disconnected = el('#inspector');
    expect(disconnected.textContent).toMatch(/Connect a road/);
    expect(disconnected.querySelectorAll('.no')).toHaveLength(5);
    key(document.body, '1');
    const tile = (x: number, y: number) => el(`[data-tile="${id(x, y)}"]`);
    const paint = (target: Element, name: string) => {
      const event = new MouseEvent(name, { bubbles: true, button: 0 });
      Object.defineProperty(event, 'pointerType', { value: 'mouse' });
      target.dispatchEvent(event);
    };
    paint(tile(12, 12), 'pointerdown');
    paint(el('#map'), 'pointerover');
    key(document.body, 'Escape');
    paint(tile(12, 13), 'pointerover');
    expect(state().tiles[id(12, 12)].kind).toBe('road');
    expect(state().tiles[id(12, 13)].kind).toBe('empty');
    key(el('#pause'), ' ', 'Space');
    expect(JSON.parse(localStorage.getItem('terrace-auto-v1')!).speed).toBe(0);
    key(document.body, ' ', 'Space');
    expect(JSON.parse(localStorage.getItem('terrace-auto-v1')!).speed).toBe(1);
    el('#step').onclick?.(new PointerEvent('click'));
    expect(state().month).toBe(0);
    click('#help');
    key(el('#map'), 'ArrowRight');
    const previous = column.value;
    key(el('#map'), 'x');
    frame!((now += 4000));
    expect(state().month).toBe(0);
    expect(column.value).toBe(previous);
    click('#cancel-dialog');
    window.dispatchEvent(new Event('blur'));
    for (let i = 0; i < 15; i++) frame!((now += 250));
    expect(state().month).toBeGreaterThan(0);
    key(document.body, ' ', 'Space');
    const month = state().month;
    frame!((now += 10000));
    expect(state().month).toBe(month);

    localStorage.setItem('terrace-manual-v1', '{broken');
    click('#load');
    expect(text('#notice')).toMatch(/damaged/);
    expect(state().month).toBe(month);
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw Error('blocked');
    });
    click('#save');
    expect(text('#notice')).toMatch(/storage is unavailable/i);
    click('#pause');
    expect(text('#save-state')).toMatch(/Storage blocked/);
    blocked.mockRestore();
    click('#export');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      click('#confirm-dialog');
      vi.advanceTimersByTime(1000);
      expect(revoke).toHaveBeenCalledWith('blob:local-export');
    } finally {
      vi.useRealTimers();
    }
    expect(exported?.download).toBe(`terrace-tide-month-${month}.json`);
    expect(exported?.href).toBe('blob:local-export');
    expect(make).toHaveBeenCalledOnce();
    expect(text('#notice')).toMatch(/download requested/i);

    click('#import');
    const input = el<HTMLInputElement>('#file');
    const pick = vi.spyOn(input, 'click').mockImplementation(() => {});
    click('#choose-file');
    expect(pick).toHaveBeenCalledOnce();
    expect(dialog.open).toBe(false);
    const upload = async (file?: { size: number; text: () => Promise<string> }) => {
      Object.defineProperty(input, 'files', { value: file ? [file] : [], configurable: true });
      await input.onchange?.(new Event('change'));
    };
    await upload();
    expect(state().month).toBe(month);
    await upload({
      size: 100001,
      text: async () => {
        throw Error('must not read oversized input');
      },
    });
    expect(text('#notice')).toMatch(/too large/);
    expect(state().month).toBe(month);
    await upload({ size: 5, text: async () => '{bad' });
    expect(text('#notice')).toMatch(/damaged/);
    expect(state().month).toBe(month);
    const imported = charterCity();
    settle(imported, 4, tick);
    const raw = serialize(imported);
    await upload({ size: raw.length, text: async () => raw });
    expect(text('#dialog-title')).toMatch(/Import this city/);
    expect(state().month).toBe(month);
    click('#confirm-dialog');
    expect(state()).toEqual(deserialize(raw));
    expect(text('#notice')).toMatch(/imported successfully/);

    const homes = imported.tiles.flatMap((tile, i) =>
      tile.kind === 'residential' && tile.amount ? [i] : [],
    );
    const jobs = imported.tiles.flatMap((tile, i) =>
      tile.kind === 'commercial' && tile.amount ? [i] : [],
    );
    expect(homes.length).toBeGreaterThan(0);
    expect(jobs.length).toBeGreaterThan(0);
    for (const [i, warning] of [
      [homes[0], /residents/],
      [jobs[0], /job spaces/],
    ] as const) {
      select(i % 16, Math.floor(i / 16));
      expect(text('#inspector')).toMatch(/✓.*✓.*✓.*✓.*✓/s);
      key(document.body, 'b');
      click('#apply');
      expect(text('#dialog-content')).toMatch(warning);
      click('#cancel-dialog');
      expect(state().tiles[i].amount).toBeGreaterThan(0);
    }
    const i = Array.from({ length: 256 }, (_, i) => i).find(
      (i) => terrainAt(i % 16, Math.floor(i / 16)) === 'land' && i !== id(5, 5),
    )!;
    select(i % 16, Math.floor(i / 16));
    click('[data-tool="wire"]');
    expect(text('#inspector')).toMatch(/Power line/);
    click('[data-tool="remove-wire"]');
    expect(text('#inspector')).toMatch(/Remove wire/);
  } finally {
    perf.mockRestore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (scroll) Object.defineProperty(Element.prototype, 'scrollIntoView', scroll);
    else Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  }
}, 25000);
