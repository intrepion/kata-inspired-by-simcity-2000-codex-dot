// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { building, drawMap, type Overlay } from '../src/art';
import { analyze, createCity, id, layUtility, place } from '../src/simulation';
import { build, charterCity } from './fixtures';

it('zoned outlines and occupied buildings have distinct colors and density details', () => {
  expect(building('empty')).toBe('');
  expect(building('road')).toBe('');
  expect(building('residential')).toContain('#66c5ab');
  expect(building('residential', 10)).toContain('#c76c54');
  expect(building('residential', 30)).toContain('#418b83');
  expect(building('commercial')).toContain('#e8c874');
  expect(building('commercial', 10)).not.toEqual(building('commercial', 20));
  expect(building('industrial')).toContain('#b6a0d1');
  expect(building('industrial', 10)).toContain('#626879');
  expect(building('park', 0, 1)).toContain('#4b8666');
});

it('map layers distinguish disconnected homes, unpowered wires and industrial pollution', () => {
  const city = charterCity(),
    home = id(13, 12);
  build(city, 13, 12, 'residential');
  build(city, 12, 12, 'industrial');
  city.tiles[id(12, 12)].amount = 30;
  build(city, 11, 12, 'industrial');
  city.tiles[id(11, 12)].amount = 30;
  build(city, 10, 12, 'industrial');
  city.tiles[id(10, 12)].amount = 30;
  layUtility(city, 13, 12, 'wire');
  const r = analyze(city);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const tile = (i: number, overlay: Overlay) => {
    svg.innerHTML = drawMap(city, r, overlay, home, 'inspect');
    return svg.querySelector(`[data-tile="${i}"]`)!;
  };
  expect(tile(home, 'roads').querySelector('.tile-top')?.getAttribute('fill')).toBe('#e0a18a');
  expect(tile(home, 'roads').textContent).toContain('×');
  expect(tile(home, 'power').innerHTML).toContain('#b04e46');
  expect(tile(home, 'water').querySelector('.tile-top')?.getAttribute('fill')).toBe('#df9985');
  expect(tile(home, 'water').textContent).toContain('×');
  const moderate = r.pollution.findIndex(
    (n, i) => n > 0 && n < 45 && city.tiles[i].terrain === 'land',
  );
  const heavy = r.pollution.findIndex((n, i) => n >= 45 && city.tiles[i].terrain === 'land');
  expect(moderate).toBeGreaterThanOrEqual(0);
  expect(heavy).toBeGreaterThanOrEqual(0);
  expect(tile(moderate, 'pollution').querySelector('.tile-top')?.getAttribute('fill')).toBe(
    '#d0bb86',
  );
  expect(tile(heavy, 'pollution').querySelector('.tile-top')?.getAttribute('fill')).toBe('#ce8b86');
  expect(tile(heavy, 'pollution').textContent).toContain(String(r.pollution[heavy]));
});

it('a district touching two separate roads is assigned deterministically', () => {
  const city = createCity();
  expect(place(city, 5, 5, 'residential').ok).toBe(true);
  expect(place(city, 4, 5, 'road').ok).toBe(true);
  expect(place(city, 6, 5, 'road').ok).toBe(true);
  const report = analyze(city);
  expect(report.roadNetwork[id(4, 5)]).not.toBe(report.roadNetwork[id(6, 5)]);
  expect(report.districts[id(5, 5)].road).toBe(true);
  expect(analyze(city)).toEqual(report);
});
