import type { Mood } from './Eggs';

/** How the eggs feel about the design. */
export function moodOf(errors: number, warnings: number, parts: number, power: boolean): Mood {
  if (!parts) return 'calm';
  if (errors) return 'worried';
  if (power) return 'thrilled';
  return warnings ? 'calm' : 'happy';
}
