import type { LaunchSite, Project, RocketConfig } from '../types';
import { CATALOG_BY_ID } from '../catalog';
import type { SledSize } from '../electrical/layout';
import { MOTOR_BY_ID, casingMassG, loadedMassG } from './motors';
import type { FlightInput } from './sim';

export const FT_PER_M = 3.28084;

/** Starting point that already meets the ARC 2027 airframe rules. */
export const DEFAULT_ROCKET: RocketConfig = {
  noseLengthMm: 150,
  upperOdMm: 66,
  upperLengthMm: 330,
  transitionLengthMm: 40,
  lowerOdMm: 56,
  lowerLengthMm: 330,
  finCount: 4,
  finRootMm: 85,
  finTipMm: 45,
  finSpanMm: 65,
  finSweepMm: 35,
  airframeMassG: 320,
  ballastG: 0,
  eggCount: 2,
  eggMassG: 59,
  bayLengthMm: 150,
  ventCount: 4,
  ventDiameterIn: 0.02,
  motorId: 'F32T',
  motorDelayS: 6,
  chuteDiameterCm: 48,
  chuteCd: 0.8,
  dragCd: 0.55,
  // Just below the top of an 800 ft flight, so the descent is slow and steady from the start
  releaseAltFt: 700,
};

export const DEFAULT_SITE: LaunchSite = { tempC: 15, elevationM: 183, windMs: 2, railLengthM: 1.83, targetFt: 800 };

export const ARC = {
  season: 2027,
  maxMassG: 650,
  minLengthMm: 650,
  minBigTubeOdMm: 66,
  minBigTubeLengthMm: 300,
  minTubeDifferenceMm: 9,
  maxImpulseNs: 80,
  eggs: 2,
  eggMinG: 55,
  eggMaxG: 63,
  targetFt: 800,
  finalsMinFt: 775,
  finalsMaxFt: 825,
  minS: 37,
  maxS: 40,
  qualifyingDeadline: '2027-04-05T23:59:00-04:00',
  finals: '2027-05-15',
  rulesUrl: 'https://www.rocketrychallenge.org/resource/2027-american-rocketry-challenge-rules/',
  handbookUrl: 'https://www.rocketrychallenge.org/resource/2027-team-handbook/',
  motorsUrl: 'https://rocketrychallenge.org/resource/2025-approved-motors-list/',
};

/** Tube walls and clearances for a paper tube with a coupler inside. */
export const bayInnerMm = (r: RocketConfig) => r.upperOdMm - 3.4;
export const sledSize = (r: RocketConfig) => ({ length: r.bayLengthMm - 8, width: Math.round(bayInnerMm(r) - 5), thickness: 3 });
export const PANEL = { length: 170, width: 100, thickness: 3, panel: true };
/** What the parts mount on: the sled, or the panel of a ground station. */
export const boardOf = (p: Pick<Project, 'ruleSet' | 'rocket'>): SledSize => (p.ruleSet === 'ground' ? PANEL : sledSize(p.rocket));
export const rocketLengthMm = (r: RocketConfig) =>
  r.noseLengthMm + r.upperLengthMm + r.transitionLengthMm + r.lowerLengthMm + Math.max(0, r.finSweepMm + r.finTipMm - r.finRootMm);

export function electronicsMassG(project: Project): number {
  return project.sheets[0].components.reduce((g, c) => g + (CATALOG_BY_ID[c.definitionId]?.massGrams ?? 0), 0);
}

export interface MassBudget {
  airframe: number; electronics: number; eggs: number; ballast: number; motor: number;
  liftoff: number; burnout: number;
}

export function massBudget(r: RocketConfig, electronicsG: number): MassBudget {
  const m = MOTOR_BY_ID[r.motorId];
  const motor = m ? loadedMassG(m) : 0;
  const eggs = r.eggCount * r.eggMassG;
  const dry = r.airframeMassG + electronicsG + eggs + r.ballastG;
  return {
    airframe: r.airframeMassG, electronics: electronicsG, eggs, ballast: r.ballastG, motor,
    liftoff: dry + motor, burnout: dry + (m ? casingMassG(m) : 0),
  };
}

/** Everything the flight simulation needs, with recovery taken from what is wired on the sled. */
export function flightInput(project: Project): FlightInput {
  const sheet = project.sheets[0];
  const input: FlightInput = { rocket: project.rocket, site: project.site, electronicsG: electronicsMassG(project), openAtFt: null };
  if (sheet.components.some(c => c.definitionId === 'jl_chute_release')) input.openAtFt = project.rocket.releaseAltFt;
  return input;
}
