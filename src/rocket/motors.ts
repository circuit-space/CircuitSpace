/**
 * NAR certified motors approved for ARC 2027, list dated 29 June 2026.
 * Impulse and propellant mass are the NAR test values ARC uses.
 * Struck-out motors and delays are left out. Clusters and D-and-below motors
 * without the impulse to lift a two-egg rocket are also left out.
 */
export interface Motor {
  id: string;
  maker: string;
  diameterMm: number;
  lengthMm: number;
  propellantG: number;
  impulseNs: number;
  avgThrustN: number;
  delays: number[];
  reloadable: boolean;
}

type Row = [string, string, number, number, number, number, number[], boolean?];

const ROWS: Row[] = [
  ['E16', 'Estes', 29, 114, 40, 33.4, [4, 6, 8]],
  ['E16W', 'AeroTech', 29, 124, 19, 40, [4, 7], true],
  ['E20W', 'AeroTech', 24, 65, 16.2, 35, [4, 7]],
  ['E22SS', 'Cesaroni', 24, 69, 13.4, 24.2, [13], true],
  ['E23T', 'AeroTech', 29, 124, 17.4, 37, [5, 8], true],
  ['E24C', 'AeroTech', 29, 110, 18.4, 36.3, [4, 7, 10]],
  ['E26W', 'Quest Q-Jet', 24, 70, 18.3, 27.8, [4, 7, 10]],
  ['E30T', 'AeroTech', 24, 70, 17.8, 33.6, [4, 7]],
  ['E30', 'Estes', 24, 70, 17.8, 33.6, [4, 7]],
  ['E31WT', 'Cesaroni', 24, 69, 11.2, 26.1, [15], true],
  ['E35W', 'Quest Q-Jet', 24, 113, 25.4, 39.4, [5, 8, 11]],
  ['E75VM', 'Cesaroni', 24, 69, 10.4, 24.8, [17], true],
  ['F15', 'Estes', 29, 114, 60, 49.6, [4, 6, 8]],
  ['F20W', 'AeroTech', 29, 73, 30, 51.8, [4, 7]],
  ['F25W', 'AeroTech', 29, 98, 35.6, 80, [4, 6]],
  ['F26FJ', 'AeroTech', 29, 98, 43.1, 62.2, [6]],
  ['F27R', 'AeroTech', 29, 83, 28.4, 49.6, [4, 8]],
  ['F29', 'Cesaroni', 29, 98, 30.9, 54.8, [12], true],
  ['F30FJ', 'AeroTech', 24, 90, 31.2, 47, [4, 6, 8]],
  ['F30WH', 'Cesaroni', 24, 133, 40, 73.1, [6], true],
  ['F31CL', 'Cesaroni', 29, 98, 25.7, 55.5, [12], true],
  ['F32T', 'AeroTech', 24, 90, 25.8, 56.9, [4, 6, 8]],
  ['F32WH', 'Cesaroni', 29, 98, 29.9, 52.8, [12], true],
  ['F35W', 'AeroTech', 24, 95, 30, 57.1, [5, 8, 11], true],
  ['F36SS', 'Cesaroni', 29, 98, 29.5, 41.2, [11], true],
  ['F36BS', 'Cesaroni', 29, 98, 25.6, 51.5, [14], true],
  ['F37W', 'AeroTech', 29, 99, 28.2, 50, [6, 10, 14], true],
  ['F40W', 'AeroTech', 29, 124, 40, 80, [4, 7, 10], true],
  ['F41W', 'Quest Q-Jet', 24, 114, 30, 45.5, [5, 8, 11]],
  ['F42T', 'AeroTech', 29, 83, 27, 52.9, [4, 8]],
  ['F44W', 'AeroTech', 24, 70, 19.7, 41.5, [4, 8]],
  ['F50T', 'AeroTech', 29, 98, 37.9, 80, [4, 6, 9]],
  ['F51BS', 'Cesaroni', 24, 101, 22, 49.9, [13], true],
  ['F51CL', 'Cesaroni', 24, 133, 33, 75, [12], true],
  ['F51NT', 'AeroTech', 24, 70, 26.5, 55.1, [10], true],
  ['F52C', 'AeroTech', 29, 112, 30, 66.2, [5, 8]],
  ['F52T', 'AeroTech', 29, 124, 36.6, 78, [6, 8, 11], true],
  ['F59WT', 'Cesaroni', 29, 98, 26.1, 57, [12], true],
  ['F63R', 'AeroTech', 24, 95, 27.6, 49.5, [10], true],
  ['F67C', 'AeroTech', 29, 112, 36.8, 77.5, [6, 9]],
  ['F67W', 'AeroTech', 29, 89, 30, 61.1, [4, 6, 9]],
  ['F70WT', 'Cesaroni', 24, 101, 22.5, 52.9, [14], true],
  ['F79SS', 'Cesaroni', 24, 133, 40.1, 67.8, [13], true],
];

export const MOTORS: Motor[] = ROWS.map(([id, maker, diameterMm, lengthMm, propellantG, impulseNs, delays, reloadable]) => ({
  id, maker, diameterMm, lengthMm, propellantG, impulseNs, delays,
  reloadable: !!reloadable,
  // The number in a motor's name is its average thrust in newtons
  avgThrustN: Number(id.match(/\d+/)![0]),
}));

export const MOTOR_BY_ID: Record<string, Motor> = Object.fromEntries(MOTORS.map(m => [m.id, m]));

/** Casing mass is not on the ARC list, so estimate it from the casing volume. */
export function casingMassG(m: Motor): number {
  const cm3 = (Math.PI / 4) * (m.diameterMm / 10) ** 2 * (m.lengthMm / 10);
  return cm3 * 0.66;
}

export const loadedMassG = (m: Motor) => casingMassG(m) + m.propellantG;
/** Cesaroni reloads ship with one long delay that is drilled shorter with the maker's tool. */
export const hasAdjustableDelay = (m: Motor) => m.maker === 'Cesaroni';
export const delayChoices = (m: Motor): number[] =>
  hasAdjustableDelay(m) ? Array.from({ length: Math.max(...m.delays) - 3 }, (_, i) => i + 4) : m.delays;

export const burnTimeS = (m: Motor) => m.impulseNs / m.avgThrustN;

/** Estimated thrust: a quick rise, a shallow peak and a tail-off that integrates to the rated impulse. */
export function thrustAt(m: Motor, t: number): number {
  const T = burnTimeS(m);
  if (t < 0 || t >= T) return 0;
  const x = t / T;
  const shape = x < 0.06 ? (x / 0.06) * 1.28 : x < 0.8 ? 1.28 - ((x - 0.06) / 0.74) * 0.36 : 0.92 * (1 - (x - 0.8) / 0.2);
  return (shape / 0.9444) * m.avgThrustN;
}
