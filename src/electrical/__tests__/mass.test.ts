import { describe, expect, it } from 'vitest';
import { massBudget, massShare } from '../mass';

describe('Mass analysis', () => {
  it('handles empty and zero-mass sheets without NaN', () => {
    expect(massShare(0, 0)).toBe(0);
    expect(massShare(1, 4)).toBe(25);
  });

  it('treats nonpositive limits as disabled', () => {
    expect(massBudget(10, 0)).toBeNull();
    expect(massBudget(10, -1)).toBeNull();
  });

  it('ignores floating point noise at the limit', () => {
    expect(massBudget(0.1 + 0.2, 0.3)).toMatchObject({ remaining: 0, exceeded: false });
  });

  it.each([
    [0, 100, 0, false],
    [95, 5, 95, false],
    [100, 0, 100, false],
    [110, -10, 110, true],
  ] as const)('reports the correct balance for %i g against 100 g', (grams, remaining, percent, exceeded) => {
    const budget = massBudget(grams, 100);
    expect(budget).toMatchObject({ remaining, exceeded });
    expect(budget?.usedPercent).toBeCloseTo(percent);
  });
});
