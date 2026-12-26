export function massShare(grams: number, totalGrams: number): number {
  return totalGrams > 0 ? (grams / totalGrams) * 100 : 0;
}
