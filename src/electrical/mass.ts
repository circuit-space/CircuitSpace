export function massShare(grams: number, totalGrams: number): number {
  return totalGrams > 0 ? (grams / totalGrams) * 100 : 0;
}

export function massBudget(grams: number, limit: number) {
  if (!(limit > 0)) return null;
  const remaining = Number((limit - grams).toFixed(9)) || 0;
  return { remaining, usedPercent: massShare(grams, limit), exceeded: remaining < 0 };
}
