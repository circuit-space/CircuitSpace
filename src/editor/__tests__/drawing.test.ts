import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../../templates';
import { bounds, routeAll } from '../drawing';

describe('Schematic drawing', () => {
  it.each(TEMPLATES)('keeps every wire of $id inside the picture', t => {
    const sheet = t.create().sheets[0], b = bounds(sheet);
    for (const [x, y] of routeAll(sheet).flatMap(r => r.path)) expect(x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1).toBe(true);
  });
});
