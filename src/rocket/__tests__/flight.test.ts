import { describe, expect, it } from 'vitest';
import { ARC, DEFAULT_ROCKET, DEFAULT_SITE, massBudget, rocketLengthMm } from '../config';
import { stability } from '../aero';
import { MOTORS, burnTimeS, thrustAt } from '../motors';
import { arcScore, calibrateDrag, rankMotors, reportedFeet, simulate, tune, type FlightInput } from '../sim';

const input: FlightInput = { rocket: DEFAULT_ROCKET, site: DEFAULT_SITE, electronicsG: 25, openAtFt: null };

describe('ARC 2027 scoring', () => {
  it('charges one point per foot and four per second outside the window', () => {
    expect(arcScore(800, 38.5)).toEqual({ altitude: 0, duration: 0, total: 0 });
    expect(arcScore(812, 41.25)).toEqual({ altitude: 12, duration: 5, total: 17 });
    expect(arcScore(790, 36.5)).toEqual({ altitude: 10, duration: 2, total: 12 });
    expect(arcScore(800, 37).duration).toBe(0);
    expect(arcScore(800, 40).duration).toBe(0);
  });
});

describe('flight simulation', () => {
  it('starts from a rocket that meets the airframe rules', () => {
    expect(massBudget(DEFAULT_ROCKET, 25).liftoff).toBeLessThan(ARC.maxMassG);
    expect(rocketLengthMm(DEFAULT_ROCKET)).toBeGreaterThanOrEqual(ARC.minLengthMm);
    expect(stability(DEFAULT_ROCKET, 25).calibers).toBeGreaterThan(1.5);
  });

  it('burns exactly the rated impulse', () => {
    for (const m of MOTORS) {
      let total = 0;
      for (let t = 0; t < burnTimeS(m); t += 0.0005) total += thrustAt(m, t) * 0.0005;
      expect(total / m.impulseNs).toBeCloseTo(1, 1);
      expect(m.impulseNs).toBeLessThanOrEqual(ARC.maxImpulseNs);
    }
  });

  it('behaves the way a rocket should', () => {
    const f = simulate(input);
    const heavier = simulate({ ...input, rocket: { ...DEFAULT_ROCKET, ballastG: 80 } });
    const windy = simulate({ ...input, site: { ...DEFAULT_SITE, windMs: 7 } });
    expect(heavier.reportedFt).toBeLessThan(f.reportedFt);
    expect(windy.reportedFt).toBeLessThan(f.reportedFt);
    expect(windy.driftM).toBeGreaterThan(f.driftM);
    expect(f.events.map(e => e.kind)).toEqual(['liftoff', 'rail', 'burnout', 'apogee', 'ejection', 'landing']);
  });

  it('matches a vacuum shot when drag is removed', () => {
    const r = { ...DEFAULT_ROCKET, dragCd: 0 };
    const f = simulate({ ...input, rocket: { ...r, motorDelayS: 15 }, site: { ...DEFAULT_SITE, windMs: 0 } });
    const m = massBudget(r, 25).liftoff / 1000, motor = MOTORS.find(x => x.id === r.motorId)!;
    const T = burnTimeS(motor), a = motor.avgThrustN / (m - motor.propellantG / 2000) - 9.80665;
    const expected = (a * T * T) / 2 + (a * T) ** 2 / (2 * 9.80665);
    expect(f.apogeeM / expected).toBeGreaterThan(0.93);
    expect(f.apogeeM / expected).toBeLessThan(1.07);
  });

  it('corrects altimeter readings for temperature', () => {
    expect(reportedFeet(243.84, 15)).toBeCloseTo(800, 0);
    // Cold air is denser, so the altimeter reads high
    expect(reportedFeet(243.84, 0)).toBeGreaterThan(800);
  });

  it('holds the parachute until its opening height', () => {
    const held = simulate({ ...input, openAtFt: 300 }), open = simulate(input);
    expect(held.durationS).toBeLessThan(open.durationS);
    expect(held.driftM).toBeLessThan(open.driftM);
  });
});

describe('tuning', () => {
  it('finds ballast, delay and parachute for the target', () => {
    const t = tune(input);
    expect(t.ok).toBe(true);
    expect(Math.abs(t.flight.reportedFt - 800)).toBeLessThan(3);
    expect(arcScore(t.flight.reportedFt, t.flight.durationS).total).toBeLessThan(3);
  });

  it('ranks motors with the usable ones first', () => {
    const ranked = rankMotors(input);
    expect(ranked).toHaveLength(MOTORS.length);
    expect(ranked[0].result.ok).toBe(true);
    const firstBad = ranked.findIndex(r => !r.result.ok);
    expect(ranked.slice(firstBad).every(r => !r.result.ok)).toBe(true);
  });

  it('recovers the drag coefficient behind a flight', () => {
    const cd = 0.68;
    const real = simulate({ ...input, rocket: { ...DEFAULT_ROCKET, dragCd: cd } }).reportedFt;
    expect(calibrateDrag(input, real)).toBeCloseTo(cd, 2);
  });
});
