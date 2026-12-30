import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TEMPLATES } from '../templates';
import { ARC, flightInput, FT_PER_M } from '../rocket/config';
import { burnTimeS, MOTOR_BY_ID } from '../rocket/motors';
import { arcScore, simulate } from '../rocket/sim';
import { COUNTDOWN, eventAt, sampleAt, usePlayback } from '../state/flightStore';
import { useApp } from '../state/appStore';
import { calm, Near, useGlider, useSeen } from './motion';
import { EggPair, feet, secs, shot } from './bits';

const LaunchScene = lazy(() => import('../scene/LaunchScene'));
/** One that falls short, one that is right and one that goes too high, all flown by the simulator. */
const MOTORS = ['F32T', 'F67W', 'F44W'];

function useFlights() {
  return useMemo(() => MOTORS.map(id => {
    const base = TEMPLATES.find(t => t.id === 'tpl-arc-scoring')!.create(), project = { ...base, rocket: { ...base.rocket, motorId: id } };
    const flight = simulate(flightInput(project)), off = Math.round(flight.reportedFt) - 800;
    return { id, project, flight, motor: MOTOR_BY_ID[id], score: arcScore(flight.reportedFt, flight.durationS).total, off, burn: burnTimeS(MOTOR_BY_ID[id]) };
  }), []);
}

/** A real launch from the app. It plays while it is on screen and moves to the next motor when it lands. */
export default function LaunchDemo() {
  const flights = useFlights(), [pick, setPick] = useState(0), f = flights[pick], flat = useApp(s => s.flat);
  const box = useRef<HTMLDivElement>(null), seen = useSeen(box, { margin: '-22% 0px -22% 0px' }), near = useSeen(box, { margin: '20% 0px' }), [drawn, setDrawn] = useState(false), [down, setDown] = useState(false);
  const alt = useRef<HTMLElement>(null), fast = useRef<HTMLElement>(null), time = useRef<HTMLElement>(null), bar = useRef<HTMLElement>(null), count = useRef<HTMLSpanElement>(null), motors = useGlider<HTMLDivElement>(pick);
  const onDrawn = useCallback(() => setDrawn(true), []);

  useEffect(() => () => usePlayback.getState().reset(), []);
  useEffect(() => {
    if (!drawn && !flat) return;
    if (!seen) { usePlayback.setState({ playing: false }); return; }
    if (flat || calm()) { usePlayback.setState({ t: eventAt(f.flight, 'apogee'), playing: false }); setDown(true); return; }
    const p = usePlayback.getState();
    if (p.t >= f.flight.durationS) p.start(); else usePlayback.setState({ playing: true });
  }, [seen, drawn, f, flat]);
  useEffect(() => {
    const k = f.flight.reportedFt / Math.max(...f.flight.samples.map(s => s.alt * FT_PER_M)), apogee = eventAt(f.flight, 'apogee'), end = f.flight.durationS;
    let last = Infinity;
    const read = () => {
      const { t, speed } = usePlayback.getState(), s = sampleAt(f.flight, Math.max(0, t));
      if (alt.current) alt.current.textContent = feet(s.alt * FT_PER_M * k);
      if (fast.current) fast.current.textContent = `${Math.round(Math.abs(s.v) * 2.23694)} mph`;
      if (time.current) time.current.textContent = secs(Math.max(0, t));
      if (bar.current) bar.current.style.transform = `scaleX(${Math.max(0, Math.min(1, (t + COUNTDOWN) / (end + COUNTDOWN)))})`;
      if (count.current) { const n = t < 0 ? String(Math.ceil(-t)) : ''; if (count.current.textContent !== n) count.current.textContent = n; }
      // The way down is long, so play it faster until just before landing
      const want = t > apogee + 1.6 && t < end - 2.4 ? 4 : 1; if (speed !== want) usePlayback.setState({ speed: want });
      const landed = t >= end - 0.02; if (landed !== last >= end - 0.02 || last === Infinity) setDown(landed);
      last = t;
    };
    read();
    return usePlayback.subscribe(read);
  }, [f]);
  const fly = (i: number) => { setPick(i); setDown(false); usePlayback.getState().start(); };
  useEffect(() => { if (!down || !seen || calm() || flat) return; const t = window.setTimeout(() => fly((pick + 1) % flights.length), 5200); return () => window.clearTimeout(t); }, [down, seen, pick]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = f.flight.durationS, lands = s < ARC.minS ? 'lands too early' : s > ARC.maxS ? 'lands too late' : 'lands on time';
  const verdict = f.score === 0 ? 'It reaches 800 feet and lands inside the time window, which is a perfect score.' : f.off < 0 ? `It stops ${-f.off} feet below the 800 foot target and ${lands}.` : `It flies ${f.off} feet above the 800 foot target and ${lands}.`;
  return (
    <div className="launch" ref={box} data-drawn={drawn}>
      {flat ? <img className="launch-still" src={shot('still-launch')} alt="" loading="lazy" /> : <Near className="launch-sky" margin="60% 0px"><Suspense fallback={null}><LaunchScene project={f.project} flight={f.flight} live={near} onDrawn={onDrawn} /></Suspense></Near>}
      <span className="launch-count" ref={count} aria-hidden="true" />
      <div className="launch-bar">
        <div className="motors glide" ref={motors} role="group" aria-label="Choose a motor">
          {flights.map((m, i) => <button key={m.id} aria-pressed={i === pick} onClick={() => fly(i)}><b>{m.motor.maker} {m.id}</b><small>{Math.round(m.motor.avgThrustN)} N for {m.burn.toFixed(1)} seconds</small></button>)}
        </div>
        <dl><div><dt>Altitude</dt><dd ref={alt}>0 ft</dd></div><div><dt>Speed</dt><dd ref={fast}>0 mph</dd></div><div><dt>Flight time</dt><dd ref={time}>0.0 s</dd></div></dl>
        <i className="launch-line" aria-hidden="true"><i ref={bar} /></i>
      </div>
      <div className="launch-result" data-on={down} role="status"><EggPair mood={f.score === 0 ? 'thrilled' : 'worried'} size={44} /><div><b>{f.score === 0 ? 'Predicted score: 0 points' : `Predicted score: ${Math.round(f.score)} points`}</b><p>{verdict} {f.score > 0 && 'A lower score is better.'}</p></div></div>
    </div>
  );
}
