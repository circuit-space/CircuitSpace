import type { RocketConfig } from '../types';
import { MOTOR_BY_ID, loadedMassG } from './motors';

export interface Station { name: string; massG: number; xMm: number }
export interface Stability { cgMm: number; cpMm: number; calibers: number; stations: Station[]; bayCenterMm: number }

/**
 * Centre of gravity from a mass table and centre of pressure from Barrowman's
 * method. Distances are measured from the tip of the nose.
 */
export function stability(r: RocketConfig, electronicsG: number): Stability {
  const xUpper = r.noseLengthMm;
  const xTrans = xUpper + r.upperLengthMm;
  const xLower = xTrans + r.transitionLengthMm;
  const xTail = xLower + r.lowerLengthMm;
  const motor = MOTOR_BY_ID[r.motorId];

  // Spread the airframe mass over its skin area, with extra at the fins and recovery gear
  const areas = [
    { name: 'Nose cone', a: 0.6 * r.noseLengthMm * r.upperOdMm * 1.3, x: r.noseLengthMm * 0.62 },
    { name: 'Payload tube', a: r.upperLengthMm * r.upperOdMm, x: xUpper + r.upperLengthMm / 2 },
    { name: 'Transition', a: r.transitionLengthMm * (r.upperOdMm + r.lowerOdMm) * 0.6, x: xTrans + r.transitionLengthMm / 2 },
    { name: 'Lower tube', a: r.lowerLengthMm * r.lowerOdMm, x: xLower + r.lowerLengthMm / 2 },
    { name: 'Parachute and cord', a: 5200, x: xLower + r.lowerLengthMm * 0.25 },
    { name: 'Fins and motor mount', a: r.finCount * ((r.finRootMm + r.finTipMm) / 2) * r.finSpanMm * 0.5 + 3600, x: xTail - r.finRootMm * 0.55 },
  ];
  const total = areas.reduce((s, x) => s + x.a, 0);
  const bayCenterMm = xTrans - r.bayLengthMm / 2 - 6;
  const stations: Station[] = areas.map(p => ({ name: p.name, massG: (p.a / total) * r.airframeMassG, xMm: p.x }));
  stations.push(
    { name: 'Eggs', massG: r.eggCount * r.eggMassG, xMm: xUpper + 62 },
    { name: 'Electronics', massG: electronicsG, xMm: bayCenterMm },
    { name: 'Ballast', massG: r.ballastG, xMm: r.noseLengthMm * 0.85 },
  );
  if (motor) stations.push({ name: 'Motor', massG: loadedMassG(motor), xMm: xTail - motor.lengthMm / 2 + 5 });
  const m = stations.reduce((s, x) => s + x.massG, 0);
  const cgMm = stations.reduce((s, x) => s + x.massG * x.xMm, 0) / m;

  // Barrowman, referenced to the nose base diameter
  const d = r.upperOdMm;
  let cn = 2, moment = 2 * 0.466 * r.noseLengthMm;
  const ratio = r.lowerOdMm / d;
  const cnT = 2 * (ratio * ratio - 1);
  if (Math.abs(cnT) > 1e-6) {
    const k = d / r.lowerOdMm;
    const xT = xTrans + (r.transitionLengthMm / 3) * (1 + (1 - k) / (1 - k * k));
    cn += cnT; moment += cnT * xT;
  }
  const R = r.lowerOdMm / 2;
  const { finSpanMm: s, finRootMm: cr, finTipMm: ct, finSweepMm: sweep } = r;
  const mid = Math.hypot(s, sweep + ct / 2 - cr / 2);
  const kfb = 1 + R / (s + R);
  const cnF = (kfb * 4 * r.finCount * (s / d) ** 2) / (1 + Math.sqrt(1 + ((2 * mid) / (cr + ct)) ** 2));
  const xF = xTail - cr + (sweep / 3) * ((cr + 2 * ct) / (cr + ct)) + (cr + ct - (cr * ct) / (cr + ct)) / 6;
  cn += cnF; moment += cnF * xF;
  const cpMm = moment / cn;
  return { cgMm, cpMm, calibers: (cpMm - cgMm) / d, stations, bayCenterMm };
}
