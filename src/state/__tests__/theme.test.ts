import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOOKS, SCHEMES, isLook, themeOf } from '../../theme';

describe('color schemes', () => {
  it('match between the 3D bench and the interface', () => {
    const css = readFileSync('src/index.css', 'utf8');
    for (const s of SCHEMES) {
      const rule = css.match(new RegExp(`\\[data-scheme='${s.id}'\\] \\{([^}]+)\\}`))?.[1] ?? '';
      expect(rule, s.id).toContain(`--h: ${s.h};`); expect(rule, s.id).toContain(`--c: ${s.c};`);
      expect(rule, s.id).toContain(`--mat: ${s.mat};`); expect(rule, s.id).toContain(`--paint: ${s.paint};`);
    }
  });
});

/** Contrast between two hex colors, as WCAG defines it. */
function contrast(a: string, b: string) {
  const light = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe('themes', () => {
  it('are evenly split between light and dark, and ordered from lightest to darkest', () => {
    expect(LOOKS.map(l => l.dark)).toEqual([false, false, false, true, true, true]);
    for (const l of LOOKS) { expect(isLook(l.id)).toBe(true); expect(themeOf(l.id)).toBe(l.dark ? 'dark' : 'light'); }
  });
  it('have easily readable text', () => { for (const l of LOOKS) { expect(contrast(l.page, l.text), l.id).toBeGreaterThan(7); expect(contrast(l.card, l.text), l.id).toBeGreaterThan(7); } });
  it('are all set up in the stylesheet and before the first paint', () => {
    const css = readFileSync('src/index.css', 'utf8'), page = readFileSync('index.html', 'utf8');
    for (const l of LOOKS) { expect(css, l.id).toMatch(new RegExp(`\\[data-look='${l.id}'\\]`)); expect(page, l.id).toContain(`'${l.id}'`); }
  });
});
