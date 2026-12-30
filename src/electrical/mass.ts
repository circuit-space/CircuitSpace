/** What one part adds, in percent of the total. */
export function massShare(grams: number, totalGrams: number): number {
  return totalGrams > 0 ? (grams / totalGrams) * 100 : 0;
}

/** How much of the electronics mass limit is used. Null when no limit is set. */
export function massLimit(grams: number, limit: number) {
  if (!(limit > 0)) return null;
  const remaining = Number((limit - grams).toFixed(9)) || 0;
  return { remaining, usedPercent: massShare(grams, limit), exceeded: remaining < 0 };
}
