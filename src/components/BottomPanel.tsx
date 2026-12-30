import { useEffect, useMemo, useRef } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type { Flight } from '../rocket/sim';
import { arcScore } from '../rocket/sim';
import { FT_PER_M } from '../rocket/config';
import { useApp, type FlightCamera } from '../state/appStore';
import { COUNTDOWN, sampleAt, usePlayback } from '../state/flightStore';
import { useSession } from '../state/sessionStore';
import { feet, Seg } from './bits';

const CAMERAS: { id: FlightCamera; label: string }[] = [{ id: 'ground', label: 'Ground' }, { id: 'follow', label: 'Follow' }, { id: 'onboard', label: 'Onboard' }];
const W = 720, H = 92, PAD = { l: 0, r: 0, t: 18, b: 16 };

function Chart({ flight, scale, targetFt }: { flight: Flight; scale: number; targetFt: number }) {
  const t = usePlayback(s => s.t), ref = useRef<SVGSVGElement>(null);
  const end = flight.durationS, top = Math.max(flight.reportedFt, targetFt) * 1.06;
  const x = (s: number) => PAD.l + (Math.max(0, s) / end) * (W - PAD.l - PAD.r), y = (ft: number) => H - PAD.b - (ft / top) * (H - PAD.t - PAD.b);
  const { line, area } = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 180; i++) { const s = sampleAt(flight, (i / 180) * end); pts.push(`${x((i / 180) * end).toFixed(1)} ${y(s.alt * scale).toFixed(1)}`); }
    return { line: `M${pts.join('L')}`, area: `M${x(0)} ${y(0)}L${pts.join('L')}L${x(end)} ${y(0)}Z` };
  }, [flight, scale, targetFt]); // eslint-disable-line react-hooks/exhaustive-deps
  const seek = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    usePlayback.getState().seek(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * end);
  };
  const marks = flight.events.filter(e => ['burnout', 'apogee', 'ejection', 'release'].includes(e.kind)).filter((e, i, all) => !all.some((o, k) => k < i && Math.abs(o.t - e.t) < end * 0.022));
  const now = sampleAt(flight, t);
  return (
    <svg ref={ref} className="chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="slider" tabIndex={0} aria-label="Flight time" aria-valuemin={0} aria-valuemax={Math.round(end)} aria-valuenow={Math.max(0, Math.round(t))} aria-valuetext={`${Math.max(0, t).toFixed(1)} seconds, ${feet(now.alt * scale)}`}
      onKeyDown={e => { const d = e.key === 'ArrowRight' ? 0.5 : e.key === 'ArrowLeft' ? -0.5 : 0; if (d) { e.preventDefault(); usePlayback.getState().seek(Math.max(0, Math.min(end, Math.max(0, t) + d))); } }}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); seek(e.clientX); }} onPointerMove={e => { if (e.buttons) seek(e.clientX); }}>
      <rect width={W} height={H} fill="transparent" />
      <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="var(--line-2)" vectorEffect="non-scaling-stroke" />
      <line x1={0} x2={W} y1={y(targetFt)} y2={y(targetFt)} stroke="var(--live)" strokeDasharray="4 4" strokeOpacity=".7" vectorEffect="non-scaling-stroke" />
      <path d={area} fill="var(--brand)" fillOpacity=".09" />
      <path d={line} fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {marks.map(e => <line key={e.kind} x1={x(e.t)} x2={x(e.t)} y1={y(e.alt * scale)} y2={y(0)} stroke="var(--line-2)" vectorEffect="non-scaling-stroke" />)}
      {t >= 0 && <line x1={x(t)} x2={x(t)} y1={4} y2={y(0)} stroke="var(--ink)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

export default function BottomPanel() {
  const flight = useSession(s => s.report?.flight), project = useSession(s => s.project)!;
  const t = usePlayback(s => s.t), playing = usePlayback(s => s.playing), speed = usePlayback(s => s.speed), camera = useApp(s => s.flightCamera), flat = useApp(s => s.flat);
  const landed = !!flight && t >= flight.durationS - 0.01;
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !playing && landed && flight) {
      const s = arcScore(flight.reportedFt, flight.durationS, project.site.targetFt);
      useApp.getState().say(project.ruleSet === 'arc2027' ? `The rocket reached ${feet(flight.reportedFt)} and landed after ${flight.durationS.toFixed(1)} seconds, for a predicted score of ${s.total.toFixed(1)}.` : `The rocket reached ${feet(flight.reportedFt)} and landed after ${flight.durationS.toFixed(1)} seconds.`);
    }
    was.current = playing;
  }, [playing, landed]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!flight) return null;
  const scale = flight.reportedFt / Math.max(1, flight.apogeeM), s = sampleAt(flight, t), end = flight.durationS;
  const pct = (at: number) => `${(at / end) * 100}%`;
  const marks = flight.events.filter(e => ['apogee', 'release'].includes(e.kind) || (e.kind === 'burnout')).filter((e, i, all) => i === 0 || Math.abs(e.t - all[i - 1].t) > end * 0.08);
  const fresh = t <= -COUNTDOWN;
  return (
    <>
      {playing && t < 0 && <div className="count" aria-live="assertive"><span key={Math.ceil(-t)}>{Math.ceil(-t)}</span></div>}
      <section className="timeline" aria-label="Flight playback">
        <div className="bar">
          {fresh ? <button className="btn live" onClick={() => { usePlayback.getState().start(); useApp.setState({ sheet: null }); }}><Play />Launch</button>
            : landed ? <button className="btn live" onClick={() => usePlayback.getState().start()}><RotateCcw />Launch again</button>
              : <button className="btn" onClick={() => usePlayback.getState().toggle()}>{playing ? <Pause /> : <Play />}{playing ? 'Pause' : 'Play'}</button>}
          {!flat && <Seg value={camera} small className="cams" role="group" aria-label="Camera">{CAMERAS.map(c => <button key={c.id} aria-pressed={camera === c.id} onClick={() => useApp.setState({ flightCamera: c.id })}>{c.label}</button>)}</Seg>}
          <button className="btn small" aria-label={`Playback speed ${speed} times`} title="Playback speed" onClick={() => usePlayback.getState().set({ speed: speed === 1 ? 2 : speed === 2 ? 4 : 1 })}>{speed}×</button>
          <div className="readout">
            <div><span>Time</span><b>{t < 0 ? `T-${Math.ceil(-t)}` : `${t.toFixed(1)} s`}</b></div>
            <div><span>Altitude</span><b>{Math.round(s.alt * scale)} ft</b></div>
            <div><span>Speed</span><b>{Math.round(Math.abs(s.v) * FT_PER_M)} ft/s</b></div>
          </div>
        </div>
        <Chart flight={flight} scale={scale} targetFt={project.site.targetFt} />
        <div style={{ position: 'relative', height: 18, fontSize: 13, color: 'var(--ink-3)' }}>
          {marks.map(e => <button key={e.kind} className={e.kind} style={{ position: 'absolute', left: pct(e.t), whiteSpace: 'nowrap', transform: e.t < end * 0.06 ? 'none' : 'translateX(-50%)' }} onClick={() => usePlayback.getState().seek(e.t)}>{e.label}</button>)}
          <button style={{ position: 'absolute', right: 0 }} onClick={() => usePlayback.getState().seek(end)}>Landing at {end.toFixed(1)} s</button>
        </div>
      </section>
    </>
  );
}
