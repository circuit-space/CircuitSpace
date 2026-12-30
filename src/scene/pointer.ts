import type { BenchPlacement } from '../types';

/** Where the pointer is on the bench, for dropping parts from the library. Kept apart so the library does not load three.js. */
export const benchPointer: { spot: BenchPlacement | null; over: boolean } = { spot: null, over: false };
