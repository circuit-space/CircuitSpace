import type { LaunchSite, RocketConfig } from '../types';
import { ARC, FT_PER_M, massBudget } from './config';
import { MOTORS, MOTOR_BY_ID, burnTimeS, delayChoices, thrustAt, type Motor } from './motors';

export interface FlightSample { t: number; alt: number; x: number; v: number; a: number; tilt: number }
export interface FlightEvent { t: number; alt: number; kind: 'liftoff' | 'rail' | 'burnout' | 'apogee' | 'ejection' | 'release' | 'landing'; label: string }
export interface Flight {
  samples: FlightSample[];
  events: FlightEvent[];
  /** True height, metres */
  apogeeM: number;
  /** What a barometric altimeter reports, feet */
  reportedFt: number;
  durationS: number;
  railExitMs: number;
  maxSpeedMs: number;
  maxAccelG: number;
  descentMs: number;
  driftM: number;
  thrustToWeight: number;
  /** Speed when the motor ejects the parachute */
  ejectionSpeedMs: number;
  /** Delay that would put ejection exactly at apogee */
  idealDelayS: number;
}

const g = 9.80665;

export function airDensity(site: LaunchSite, altM = 0): number {
  const T = site.tempC + 273.15 - 0.0065 * altM;
  const p = 101325 * Math.pow(1 - 2.25577e-5 * (site.elevationM + altM), 5.25588);
  return p / (287.05 * T);
}

/** Barometric altimeters assume 15 °C on the ground (ARC handbook, appendix 9). */
export const reportedFeet = (trueM: number, tempC: number) => trueM * FT_PER_M * (288.15 / (273.15 + tempC));

export interface FlightInput {
  rocket: RocketConfig;
  site: LaunchSite;
  electronicsG: number;
  /** Height where the main parachute opens. Null opens it at ejection */
  openAtFt: number | null;
}

export function simulate(input: FlightInput, record = true): Flight {
  const { rocket: r, site } = input;
  const motor: Motor = MOTOR_BY_ID[r.motorId] ?? MOTORS[0];
  const mass = massBudget(r, input.electronicsG);
  const burn = burnTimeS(motor);
  const area = (Math.PI / 4) * (Math.max(r.upperOdMm, r.lowerOdMm) / 1000) ** 2;
  const chuteArea = (Math.PI / 4) * (r.chuteDiameterCm / 100) ** 2;
  const rho0 = airDensity(site);
  const ejectAt = burn + r.motorDelayS;
  const dt = 0.01;

  const samples: FlightSample[] = [];
  const events: FlightEvent[] = [{ t: 0, alt: 0, kind: 'liftoff', label: 'Liftoff' }];
  let x = 0, y = 0, vx = 0, vy = 0, t = 0;
  let burned = 0, onRail = true, moving = false;
  let railExitMs = 0, maxSpeedMs = 0, maxA = 0, apogeeM = 0, apogeeT = 0, ejectionSpeedMs = 0, descentMs = 0;
  let didBurnout = false, didApogee = false, ejected = false, open = false;
  let tilt = 0;

  for (let i = 0; i < 40000; i++) {
    const thrust = thrustAt(motor, t);
    burned = Math.min(motor.propellantG, burned + (thrust * dt / motor.impulseNs) * motor.propellantG);
    const m = (mass.liftoff - burned) / 1000;
    const rho = rho0 * Math.exp(-y / 8600);
    // Wind builds from the ground up
    const wind = site.windMs * Math.min(1.25, 0.6 + 0.4 * Math.pow(Math.max(y, 0) / 30, 0.3));
    const rx = vx - wind, ry = vy;
    const speed = Math.hypot(rx, ry);

    let ax = 0, ay = -g;
    if (!ejected) {
      const q = 0.5 * rho * speed * r.dragCd * area;
      if (onRail) {
        ay += (thrust - q * ry) / m;
        if (!moving && ay <= 0) ay = 0; else moving = true;
      } else {
        // A stable rocket points into the air it is flying through
        const ux = speed > 0.5 ? rx / speed : 0, uy = speed > 0.5 ? ry / speed : 1;
        ax += (thrust * ux - q * rx) / m;
        ay += (thrust * uy - q * ry) / m;
        tilt = Math.atan2(ux, uy);
      }
    } else {
      const cda = open ? r.chuteCd * chuteArea : Math.max(0.006, 0.05 * r.chuteCd * chuteArea) + r.dragCd * area * 2;
      const q = 0.5 * rho * speed * cda;
      const k = Math.min(1 / dt, q / m);
      ax += -k * rx; ay += -k * ry;
      tilt *= 0.985;
    }

    vx += ax * dt; vy += ay * dt;
    if (onRail) vx = 0;
    x += vx * dt; y += vy * dt; t += dt;
    const v = Math.hypot(vx, vy);
    if (!ejected) { maxSpeedMs = Math.max(maxSpeedMs, v); maxA = Math.max(maxA, Math.hypot(ax, ay + g) / g); }

    if (onRail && y >= site.railLengthM) { onRail = false; railExitMs = vy; events.push({ t, alt: y, kind: 'rail', label: 'Leaves the rail' }); }
    if (!didBurnout && t >= burn) { didBurnout = true; events.push({ t, alt: y, kind: 'burnout', label: 'Burnout' }); }
    if (y > apogeeM) { apogeeM = y; apogeeT = t; }
    if (!didApogee && moving && vy < 0 && y > 1) { didApogee = true; events.push({ t: apogeeT, alt: apogeeM, kind: 'apogee', label: 'Apogee' }); }
    if (!ejected && t >= ejectAt) {
      ejected = true; ejectionSpeedMs = v;
      events.push({ t, alt: y, kind: 'ejection', label: input.openAtFt != null ? 'Ejection, chute held closed' : 'Parachute opens' });
      if (input.openAtFt == null) open = true;
    }
    if (ejected && !open && y * FT_PER_M <= input.openAtFt! && vy < 0) {
      open = true; events.push({ t, alt: y, kind: 'release', label: 'Chute Release opens' });
    }
    if (open && vy < 0) descentMs = -vy;
    if (record && i % 5 === 0) samples.push({ t, alt: Math.max(0, y), x, v: vy, a: ay, tilt });
    if (moving && y <= 0 && t > 1) break;
    if (!moving && t > burn) break;
  }
  if (!open) descentMs = Math.abs(vy);
  events.push({ t, alt: 0, kind: 'landing', label: 'Landing' });
  if (record) samples.push({ t, alt: 0, x, v: vy, a: 0, tilt: 0 });
  events.sort((a, b) => a.t - b.t);

  return {
    samples, events, apogeeM, reportedFt: reportedFeet(apogeeM, site.tempC), durationS: t,
    railExitMs, maxSpeedMs, maxAccelG: maxA, descentMs, driftM: x,
    thrustToWeight: motor.avgThrustN / ((mass.liftoff / 1000) * g),
    ejectionSpeedMs, idealDelayS: Math.max(0, apogeeT - burn),
  };
}

export interface ArcScore { altitude: number; duration: number; total: number }

/** ARC 2027 rules 4.5 and 4.6: one point per foot, four per second outside 37 to 40 s. */
export function arcScore(altitudeFt: number, durationS: number, targetFt = ARC.targetFt): ArcScore {
  const altitude = Math.abs(Math.round(altitudeFt) - targetFt);
  const s = Math.round(durationS * 100) / 100;
  const off = s < ARC.minS ? ARC.minS - s : s > ARC.maxS ? s - ARC.maxS : 0;
  const duration = Math.round(off * 4 * 100) / 100;
  return { altitude, duration, total: Math.round((altitude + duration) * 100) / 100 };
}

function bisect(f: (x: number) => number, lo: number, hi: number, steps = 22): number {
  let a = lo, b = hi;
  const rising = f(hi) > f(lo);
  for (let i = 0; i < steps; i++) {
    const mid = (a + b) / 2;
    if (f(mid) > 0 === rising) b = mid; else a = mid;
  }
  return (a + b) / 2;
}

export const closestDelay = (motor: Motor, ideal: number) =>
  delayChoices(motor).reduce((best, d) => (Math.abs(d - ideal - 0.3) < Math.abs(best - ideal - 0.3) ? d : best));

export type Tune =
  | { ok: true; ballastG: number; motorDelayS: number; chuteDiameterCm: number; flight: Flight }
  | { ok: false; reason: 'too-heavy' | 'too-low' | 'too-high'; flight: Flight };

/** Find the ballast, delay and parachute that hit the target altitude and time. */
export function tune(input: FlightInput, targetS = (ARC.minS + ARC.maxS) / 2): Tune {
  const base: RocketConfig = { ...input.rocket, ballastG: 0 };
  const motor = MOTOR_BY_ID[base.motorId] ?? MOTORS[0];
  const run = (patch: Partial<RocketConfig>) => simulate({ ...input, rocket: { ...base, ...patch } }, false);
  const pickDelay = (ideal: number) => closestDelay(motor, ideal);

  const empty = run({});
  const room = ARC.maxMassG - massBudget(base, input.electronicsG).liftoff;
  if (room < 0) return { ok: false, reason: 'too-heavy', flight: empty };
  let delay = pickDelay(empty.idealDelayS);
  const at = (ballastG: number) => run({ ballastG, motorDelayS: delay }).reportedFt - input.site.targetFt;
  if (at(0) < 0) return { ok: false, reason: 'too-low', flight: empty };
  if (at(room) > 0) return { ok: false, reason: 'too-high', flight: empty };
  let ballastG = bisect(at, 0, room);
  delay = pickDelay(run({ ballastG }).idealDelayS);
  ballastG = bisect(at, 0, room);
  const chuteDiameterCm = bisect(d => run({ ballastG, motorDelayS: delay, chuteDiameterCm: d }).durationS - targetS, 15, 130);
  const patch = { ballastG: Math.round(ballastG), motorDelayS: delay, chuteDiameterCm: Math.round(chuteDiameterCm) };
  return { ok: true, ...patch, flight: run(patch) };
}

export interface MotorFit { motor: Motor; result: Tune; safeExit: boolean }

/** Try every approved motor and keep the ones that can reach the target. */
export function rankMotors(input: FlightInput): MotorFit[] {
  return MOTORS.map(motor => {
    const result = tune({ ...input, rocket: { ...input.rocket, motorId: motor.id, motorDelayS: delayChoices(motor)[0] } });
    return { motor, result, safeExit: result.flight.railExitMs * FT_PER_M >= 40 };
  }).sort((a, b) => score(a) - score(b));

  function score(f: MotorFit) {
    if (!f.result.ok) return 1000 + Math.abs(f.result.flight.reportedFt - input.site.targetFt);
    const late = Math.abs(f.result.motorDelayS - f.result.flight.idealDelayS);
    return (f.safeExit ? 0 : 300) + late * 12 + (f.motor.reloadable ? 6 : 0) + f.result.ballastG * 0.05;
  }
}

/** Drag coefficient that makes the simulation agree with a real flight. */
export function calibrateDrag(input: FlightInput, actualFt: number): number | null {
  const f = (dragCd: number) => simulate({ ...input, rocket: { ...input.rocket, dragCd } }, false).reportedFt - actualFt;
  if (f(0.15) < 0 || f(1.8) > 0) return null;
  return Math.round(bisect(f, 0.15, 1.8) * 1000) / 1000;
}
