import { useEffect, useMemo, useRef, useState } from 'react';
import { TEMPLATES } from '../templates';
import { ARC, flightInput, FT_PER_M } from '../rocket/config';
import { simulate } from '../rocket/sim';
import { MOTOR_BY_ID } from '../rocket/motors';
import { useApp } from '../state/appStore';
import { sampleAt } from '../state/flightStore';
import { calm, useSeen } from './motion';
import { EggPair, feet, secs } from './bits';

const TOP = 960, END = 46;

/** The season's mission, drawn from the ARC starter's own simulated flight. */
export function FlightCard() {
  const p = useMemo(() => TEMPLATES.find(t => t.id === 'tpl-arc-scoring')!.create(), []), f = useMemo(() => simulate(flightInput(p)), [p]);
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(1200), [at, setAt] = useState<number | null>(null), theme = useApp(s => s.theme);
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(320, e.contentRect.width))); o.observe(box.current!); return () => o.disconnect(); }, []);
  const small = w < 760, h = small ? 420 : 540, base = h - 64, left = small ? 16 : Math.max(24, (w - 1200) / 2), right = small ? 16 : left;
  const x = (t: number) => left + (t / END) * (w - left - right), y = (ft: number) => base - (ft / TOP) * (base - 24);
  // The altimeter reads a little differently from the true height, so scale the curve to what it reports
  const k = f.reportedFt / Math.max(...f.samples.map(s => s.alt * FT_PER_M)), ft = (alt: number) => alt * FT_PER_M * k;
  const line = (from: number, to: number) => f.samples.filter((s, i) => s.t >= from && s.t <= to && (i % 3 === 0 || i === f.samples.length - 1)).map((s, i) => `${i ? 'L' : 'M'}${x(s.t).toFixed(1)} ${y(ft(s.alt)).toFixed(1)}`).join('');
  const event = (kind: string) => f.events.find(e => e.kind === kind)!, burn = event('burnout'), top = event('apogee'), release = event('release'), land = event('landing');
  const now = at === null ? null : f.samples.reduce((a, s) => (Math.abs(s.t - at) < Math.abs(a.t - at) ? s : a)), motor = MOTOR_BY_ID[p.rocket.motorId];
  // The rocket flies along its own curve the first time you reach it
  const seen = useSeen(box, { once: true, margin: '0px 0px -30% 0px' }), [p01, setP] = useState(0), [run, setRun] = useState(0);
  useEffect(() => {
    if (!seen) return;
    if (calm()) { setP(1); return; }
    let raf = 0; const t0 = performance.now(), step = (now: number) => { const u = Math.min(1, Math.max(0, now - t0) / 5600); setP(u ** 1.5); if (u < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [seen, run]);
  const t = p01 * land.t, done = p01 >= 1, ship = sampleAt(f, t), ahead = sampleAt(f, Math.min(land.t, t + 0.25)), chute = t > release.t + 0.2;
  const lean = chute ? 0 : t > top.t + 0.2 ? 180 : (Math.atan2(x(ahead.t) - x(ship.t), y(ft(ship.alt)) - y(ft(ahead.alt)) || 0.001) * 180) / Math.PI;
  const full = useMemo(() => line(0, land.t), [w]), hot = useMemo(() => line(0, burn.t + 0.02), [w]); // eslint-disable-line react-hooks/exhaustive-deps
  const days = Math.ceil((new Date(ARC.qualifyingDeadline).getTime() - Date.now()) / 86400000);
  const move = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(land.t, ((e.clientX - r.left - left) / (w - left - right)) * END))); };
  const tag = ({ t: at_, alt, title, text, dx = 14, dy = -10, end }: { t: number; alt: number; title: string; text: string; dx?: number; dy?: number; end?: boolean }) => (
    <g key={at_} className="tag" data-on={t >= at_} transform={`translate(${x(at_)} ${y(alt)})`}><circle r={4.5} className="stop" /><text x={dx} y={dy} textAnchor={end ? 'end' : 'start'}><tspan className="t">{title}</tspan>{!small && text && <tspan x={dx} dy="1.35em">{text}</tspan>}</text></g>
  );
  return (
    <section className="flight" id="arc" aria-labelledby="arc-title">
      <div className="wrap split-head">
        <h2 id="arc-title">Prepare for the 2027 American Rocketry Challenge</h2>
        <div className="stack"><p>This season, rockets must carry two raw eggs to {ARC.targetFt} feet and land between {ARC.minS} and {ARC.maxS} seconds after liftoff without breaking them. CircuitSpace checks your design against the official rules and predicts your score.</p>
          {days > 0 && <p>Qualifying flights are due by April 5, 2027, which is {days} {days === 1 ? 'day' : 'days'} away.</p>}</div>
      </div>
      <div ref={box} className="flight-box">
        <svg width={w} height={h} data-theme={theme} role="img" aria-label={`Altitude over time. The rocket reaches ${feet(f.reportedFt)} and lands after ${secs(f.durationS)}.`} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
          {[200, 400, 600].map(v => <g key={v}><path className="grid" d={`M0 ${y(v)}H${w}`} />{!small && (v > 200 || w >= 1000) && <text className="axis" x={left} y={y(v) - 6}>{v} ft</text>}</g>)}
          <rect className="window" x={x(ARC.minS)} y={y(TOP) } width={x(ARC.maxS) - x(ARC.minS)} height={base - y(TOP)} />
          {(() => { const tight = w - x(ARC.maxS) < 210, at = tight ? x(ARC.minS) - 12 : x(ARC.maxS) + 16; return <text className="win" x={at} y={y(small ? 590 : tight ? 660 : 540)} textAnchor={tight ? 'end' : 'start'}><tspan className="t">{ARC.minS} to {ARC.maxS} seconds</tspan>{!small && <><tspan x={at} dy="1.4em">4 points are added for each</tspan><tspan x={at} dy="1.3em">second outside this window</tspan></>}</text>; })()}
          <path className="goal" d={`M0 ${y(800)}H${w}`} />
          <text x={small ? w - 16 : x(ARC.minS) - 16} y={y(800) - 12} textAnchor="end"><tspan className="t">800 ft</tspan>{!small && <tspan dx="10">1 point is added for each foot above or below</tspan>}</text>
          <path className="ground" d={`M0 ${base}H${w}`} />
          <clipPath id="flown"><rect x="0" y="-20" width={x(t)} height={h + 40} /></clipPath><path className="path ahead" d={full} /><g clipPath="url(#flown)"><path className="path" d={full} /><path className="path burn" d={hot} /></g>
          {tag({ t: burn.t, alt: ft(burn.alt), title: "Motor burns out", text: motor ? `${motor.maker} ${motor.id} motor` : '', dx: 16, dy: 2 })}
          {tag({ t: top.t, alt: ft(top.alt), title: "", text: "" })}
          {tag({ t: release.t, alt: ft(release.alt), title: "Parachute opens", text: `Released at ${p.rocket.releaseAltFt} ft by a Chute Release`, dx: 18, dy: -20 })}
          <g transform={`translate(${x(0)} ${base + 26})`}><text><tspan className="t">Liftoff</tspan>{!small && <tspan x="0" dy="1.35em">{ARC.maxMassG} g or less at liftoff</tspan>}</text></g>
          <g className="tag" data-on={done} transform={`translate(${x(land.t)} ${base + 26})`}><text textAnchor="middle"><tspan className="t">Landing</tspan>{!small && <tspan x="0" dy="1.35em">With both eggs unbroken</tspan>}</text></g>
          {!done && seen && <g className="ship" transform={`translate(${x(ship.t)} ${y(ft(ship.alt))})`}>{chute && <path className="canopy" d="M-17 -20C-17 -33 -9 -40 0 -40S17 -33 17 -20C12 -23 6 -23 0 -20-6 -23-12 -23-17 -20ZM-16 -20L0 -4 16 -20" />}<g transform={`rotate(${lean})`}><path className="body" d="M0 -17C3.6 -12 4.6 -7 4.6 -2V8L9 13V17L3 15H-3L-9 17V13L-4.6 8V-2C-4.6 -7 -3.6 -12 0 -17Z" />{t < burn.t && <path className="fire" d="M-3 16Q0 34 3 16Z" />}</g></g>}
          <foreignObject className="tag" data-on={done} x={x(land.t) - 30} y={base - 42} width={60} height={42}><EggPair mood="happy" size={40} /></foreignObject>
          {now && <g className="scrub" transform={`translate(${x(now.t)} 0)`}><path d={`M0 ${y(ft(now.alt))}V${base}`} /><circle cy={y(ft(now.alt))} r={6} /><g transform={`translate(${now.t > 30 ? -12 : 12} ${Math.min(base - 46, y(ft(now.alt)) + 34)})`}><text textAnchor={now.t > 30 ? 'end' : 'start'}><tspan className="t">{feet(ft(now.alt))}</tspan><tspan x="0" dy="1.35em">{secs(now.t)}, {Math.abs(Math.round(now.v * FT_PER_M))} ft/s {now.v >= 0 ? 'up' : 'down'}</tspan></text></g></g>}
        </svg>
      </div>
      <p className="wrap flight-foot">This is a simulated flight of the ARC Starter template. Move your pointer along the curve to see the altitude and speed at any moment. <button className="as-link" onClick={() => { setP(0); setRun(n => n + 1); }}>Play it again</button></p>
    </section>
  );
}
