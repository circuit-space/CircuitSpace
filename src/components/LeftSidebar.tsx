import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Check, Crosshair, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { FlightRecord, LaunchSite, RocketConfig } from '../types';
import { ARC, DEFAULT_ROCKET, FT_PER_M, flightInput, massBudget } from '../rocket/config';
import { arcScore, calibrateDrag, rankMotors, tune, type MotorFit } from '../rocket/sim';
import { MOTOR_BY_ID, MOTORS, delayChoices, hasAdjustableDelay } from '../rocket/motors';
import { preflight } from '../rocket/preflight';
import { ventSize } from '../validation/rules';
import { useApp, type FlyTab } from '../state/appStore';
import { usePlayback } from '../state/flightStore';
import { useSession } from '../state/sessionStore';
import { generateId } from '../utils/id';
import ComponentLibrary from './ComponentLibrary';
import { feet, grams, NumberField, plural, secs, Seg, Slider, Switch, Tabs } from './bits';

const setRocket = (patch: Partial<RocketConfig>) => useSession.getState().edit(p => ({ ...p, rocket: { ...p.rocket, ...patch } }), `rocket:${Object.keys(patch)}`);
const setSite = (patch: Partial<LaunchSite>) => useSession.getState().edit(p => ({ ...p, site: { ...p.site, ...patch } }), `site:${Object.keys(patch)}`);
const mm = (v: number) => `${v} mm`;

function Airframe() {
  const project = useSession(s => s.project)!, r = project.rocket, arc = project.ruleSet === 'arc2027';
  const vent = ventSize(r.upperOdMm, r.bayLengthMm, r.ventCount, project.ruleSet);
  return (
    <>
      <div className="panel-head"><h2>Airframe</h2><button className="icon-btn small" title="Reset the airframe" aria-label="Reset the airframe" onClick={() => { useSession.getState().edit(p => ({ ...p, rocket: { ...DEFAULT_ROCKET, eggCount: p.rocket.eggCount } })); useApp.getState().say('Airframe reset', { label: 'Undo', run: useSession.getState().undo }); }}><RotateCcw /></button></div>
      <div className="panel-body">
        <div className="group stack">
          <h3 style={{ marginBottom: 0 }}>Payload tube</h3>
          <Slider label="Outside diameter" value={r.upperOdMm} min={54} max={104} format={mm} onChange={v => setRocket({ upperOdMm: v })} />
          <Slider label="Length" value={r.upperLengthMm} min={180} max={520} step={5} format={mm} onChange={v => setRocket({ upperLengthMm: v, bayLengthMm: Math.min(r.bayLengthMm, v - 40) })} />
          <Slider label="Electronics bay" value={r.bayLengthMm} min={90} max={260} step={5} format={mm} onChange={v => setRocket({ bayLengthMm: v })} />
          <Slider label="Nose cone" value={r.noseLengthMm} min={60} max={300} step={5} format={mm} onChange={v => setRocket({ noseLengthMm: v })} />
          {arc && <p className="muted" style={{ fontSize: 13 }}>For ARC, one body tube must be at least {ARC.minBigTubeOdMm} mm in diameter and {ARC.minBigTubeLengthMm} mm long, and the other must differ in diameter by at least {ARC.minTubeDifferenceMm} mm.</p>}
        </div>
        <div className="group stack">
          <h3 style={{ marginBottom: 0 }}>Booster tube</h3>
          <Slider label="Outside diameter" value={r.lowerOdMm} min={34} max={104} format={mm} onChange={v => setRocket({ lowerOdMm: v })} />
          <Slider label="Length" value={r.lowerLengthMm} min={180} max={620} step={5} format={mm} onChange={v => setRocket({ lowerLengthMm: v })} />
          <Slider label="Transition" value={r.transitionLengthMm} min={15} max={100} step={5} format={mm} onChange={v => setRocket({ transitionLengthMm: v })} />
        </div>
        <div className="group stack">
          <div className="row between"><h3>Fins</h3><Seg value={r.finCount} small role="group" aria-label="Number of fins">{[3, 4, 6].map(n => <button key={n} aria-pressed={r.finCount === n} onClick={() => setRocket({ finCount: n })}>{n}</button>)}</Seg></div>
          <Slider label="Span" value={r.finSpanMm} min={25} max={130} format={mm} onChange={v => setRocket({ finSpanMm: v })} />
          <Slider label="Root chord" value={r.finRootMm} min={35} max={180} format={mm} onChange={v => setRocket({ finRootMm: v })} />
          <Slider label="Tip chord" value={r.finTipMm} min={0} max={150} format={mm} onChange={v => setRocket({ finTipMm: v })} />
          <Slider label="Sweep" value={r.finSweepMm} min={0} max={130} format={mm} onChange={v => setRocket({ finSweepMm: v })} />
        </div>
        <div className="group stack">
          <h3 style={{ marginBottom: 0 }}>Vent holes</h3>
          <div className="row between"><span className="label">Number of holes</span><Seg value={r.ventCount} small role="group" aria-label="Number of vent holes">{[1, 2, 3, 4].map(n => <button key={n} aria-pressed={r.ventCount === n} onClick={() => setRocket({ ventCount: n })}>{n}</button>)}</Seg></div>
          <Slider label="Diameter" value={r.ventDiameterIn} min={0.01} max={0.2} step={0.001} format={v => `${v.toFixed(3)} in`} onChange={v => setRocket({ ventDiameterIn: v })} />
          <button className="btn small" style={{ justifySelf: 'start' }} disabled={Math.abs(vent - r.ventDiameterIn) < 0.0015} onClick={() => setRocket({ ventDiameterIn: Math.round(vent * 1000) / 1000 })}>Use the recommended {vent.toFixed(3)} in</button>
        </div>
        <div className="group stack">
          <h3 style={{ marginBottom: 0 }}>Payload and mass</h3>
          <div className="row between"><span className="label">Number of eggs</span><Seg value={r.eggCount} small role="group" aria-label="Number of eggs">{[0, 1, 2].map(n => <button key={n} aria-pressed={r.eggCount === n} onClick={() => setRocket({ eggCount: n })}>{n}</button>)}</Seg></div>
          {r.eggCount > 0 && <Slider label="Mass of each egg" value={r.eggMassG} min={50} max={68} format={grams} onChange={v => setRocket({ eggMassG: v })} />}
          <Slider label="Airframe mass" value={r.airframeMassG} min={100} max={1200} step={5} format={grams} onChange={v => setRocket({ airframeMassG: v })} />
          <p className="muted" style={{ fontSize: 13 }}>Weigh your rocket with its parachute but without the motor, eggs or electronics. This has the largest effect on how accurate the simulation is.</p>
        </div>
      </div>
    </>
  );
}

const REASON = { 'too-heavy': 'The rocket weighs more than 650 g with this motor', 'too-low': 'This motor cannot reach the target altitude', 'too-high': 'This motor flies past the target altitude even with ballast' };
function applyTune(motorId?: string) {
  const S = useSession.getState(), p = S.project!;
  const rocket = motorId ? { ...p.rocket, motorId, motorDelayS: delayChoices(MOTOR_BY_ID[motorId])[0] } : p.rocket;
  const t = tune({ ...flightInput(p), rocket });
  usePlayback.getState().reset();
  if (!('reason' in t)) {
    S.edit(q => ({ ...q, rocket: { ...rocket, ballastG: t.ballastG, motorDelayS: t.motorDelayS, chuteDiameterCm: t.chuteDiameterCm } }));
    useApp.getState().say(`Tuned with ${t.ballastG} g of ballast, a ${t.motorDelayS} s delay and a ${t.chuteDiameterCm} cm parachute.`, { label: 'Undo', run: S.undo });
  } else {
    if (motorId) S.edit(q => ({ ...q, rocket }));
    useApp.getState().say(`${REASON[t.reason]}. Try another motor.`, { label: 'Compare motors', run: () => useApp.setState({ flyTab: 'motors' }) });
  }
}

function Simulate() {
  const project = useSession(s => s.project)!, r = project.rocket, site = project.site, arc = project.ruleSet === 'arc2027', motor = MOTOR_BY_ID[r.motorId];
  const chuteRelease = project.sheets[0].components.some(c => c.definitionId === 'jl_chute_release');
  return (
    <>
      <div className="group stack">
        <button className="btn primary wide" onClick={() => applyTune()}><Crosshair />Tune for {site.targetFt} ft{arc ? ' and 38.5 s' : ''}</button>
        <p className="muted" style={{ fontSize: 13 }}>Tuning finds the ballast, delay and parachute size that bring this rocket closest to the target with your motor and weather.</p>
      </div>
      <div className="group stack">
        <label className="field"><span>Motor</span>
          <select className="input" value={r.motorId} onChange={e => { const m = MOTOR_BY_ID[e.target.value], ds = delayChoices(m); setRocket({ motorId: m.id, motorDelayS: ds.includes(r.motorDelayS) ? r.motorDelayS : ds[0] }); }}>
            {[...new Set(MOTORS.map(m => m.maker))].map(k => <optgroup key={k} label={k}>{MOTORS.filter(m => m.maker === k).map(m => <option key={m.id} value={m.id}>{m.id}, {m.impulseNs} Ns</option>)}</optgroup>)}
          </select>
        </label>
        {motor && (hasAdjustableDelay(motor)
          ? <Slider label="Ejection delay" value={r.motorDelayS} min={4} max={Math.max(...delayChoices(motor))} format={v => `${v} s`} onChange={v => setRocket({ motorDelayS: v })} />
          : <div className="row between"><span className="label">Ejection delay</span><Seg value={r.motorDelayS} small role="group" aria-label="Ejection delay">{delayChoices(motor).map(d => <button key={d} aria-pressed={r.motorDelayS === d} onClick={() => setRocket({ motorDelayS: d })}>{d} s</button>)}</Seg></div>)}
        <Slider label="Ballast" value={r.ballastG} min={0} max={250} format={grams} onChange={v => setRocket({ ballastG: v })} />
        <Slider label="Parachute diameter" value={r.chuteDiameterCm} min={20} max={130} format={v => `${v} cm`} onChange={v => setRocket({ chuteDiameterCm: v })} />
        {chuteRelease && <Slider label="Chute Release altitude" value={r.releaseAltFt} min={100} max={800} step={100} format={feet} onChange={v => setRocket({ releaseAltFt: v })} />}
        <Slider label="Drag coefficient" value={r.dragCd} min={0.25} max={1.2} step={0.005} format={v => v.toFixed(3)} onChange={v => setRocket({ dragCd: v })} />
      </div>
      <div className="group stack">
        <h3 style={{ marginBottom: 0 }}>Launch conditions</h3>
        <Slider label="Temperature" value={site.tempC} min={-10} max={42} format={v => `${Math.round(v * 1.8 + 32)} °F, ${v} °C`} onChange={v => setSite({ tempC: v })} />
        <Slider label="Wind" value={site.windMs} min={0} max={9} step={0.25} format={v => `${Math.round(v * 2.23694)} mph`} onChange={v => setSite({ windMs: v })} />
        <Slider label="Field elevation" value={site.elevationM} min={0} max={2400} step={10} format={v => feet(v * FT_PER_M)} onChange={v => setSite({ elevationM: v })} />
        <Slider label="Rail length" value={site.railLengthM} min={0.9} max={3.05} step={0.01} format={v => `${(v * FT_PER_M).toFixed(1)} ft`} onChange={v => setSite({ railLengthM: v })} />
        <Slider label="Target altitude" value={site.targetFt} min={arc ? 750 : 200} max={arc ? 850 : 3000} step={5} format={feet} onChange={v => setSite({ targetFt: v })} />
      </div>
    </>
  );
}

function Motors() {
  const project = useDeferredValue(useSession(s => s.project)!);
  const [fits, setFits] = useState<MotorFit[] | null>(null);
  const current = useSession(s => s.project!.rocket.motorId);
  // Ranking ignores the values that tuning replaces
  const { rocket, site } = project, input = useMemo(() => flightInput(project), [project]);
  const key = JSON.stringify([{ ...rocket, motorId: 0, motorDelayS: 0, ballastG: 0, chuteDiameterCm: 0 }, site, input.electronicsG, input.openAtFt]);
  useEffect(() => { setFits(null); const t = window.setTimeout(() => setFits(rankMotors(input)), 60); return () => window.clearTimeout(t); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!fits) return <div className="empty"><p>Simulating all {MOTORS.length} approved motors</p></div>;
  const good = fits.filter(f => f.result.ok), rest = fits.filter(f => !f.result.ok);
  return (
    <>
      <div className="group"><p>{good.length ? `${good.length} of the ${MOTORS.length} motors approved for ARC 2027 can bring this rocket to ${site.targetFt} ft. The best matches are listed first.` : `None of the motors approved for ARC 2027 can bring this rocket to ${site.targetFt} ft. Try a lighter airframe or a lower target altitude.`}</p></div>
      <div className="stack tight">
        {good.map(({ motor, result, safeExit }) => {
          if (!result.ok) return null;
          const s = arcScore(result.flight.reportedFt, result.flight.durationS, site.targetFt);
          return (
            <button key={motor.id} className={`motor${motor.id === current ? ' on' : ''}`} aria-pressed={motor.id === current} onClick={() => applyTune(motor.id)}>
              <b>{motor.id}</b><span>{motor.impulseNs} Ns</span><small>{motor.maker}, {motor.diameterMm} mm{motor.reloadable ? ', reloadable' : ''}</small><small>{secs(result.flight.durationS)}</small>
              <small>{result.ballastG} g ballast, {result.motorDelayS} s delay, {result.chuteDiameterCm} cm parachute{safeExit ? '' : ', slow off the rail'}{project.ruleSet === 'arc2027' && s.duration ? `, ${s.duration.toFixed(1)} duration points` : ''}</small>
            </button>
          );
        })}
      </div>
      {!!rest.length && <details><summary>{plural(rest.length, 'motor')} that cannot reach the target</summary><ul className="stack tight">{rest.map(({ motor, result }) => <li key={motor.id} className="row between" style={{ fontSize: 14 }}><span>{motor.id} <span className="muted">{motor.maker}</span></span><span className="muted">{!('reason' in result) ? '' : { 'too-heavy': 'Too heavy', 'too-low': 'Too weak', 'too-high': 'Too strong' }[result.reason]}</span></li>)}</ul></details>}
      <p className="muted" style={{ fontSize: 13, padding: '12px 0' }}>Impulse and propellant mass come from the <a href={ARC.motorsUrl} target="_blank" rel="noreferrer">NAR approved motor list</a> dated June 29, 2026. Casing mass and thrust curves are estimates.</p>
    </>
  );
}

function Preflight() {
  const project = useSession(s => s.project)!, groups = useMemo(() => preflight(project), [project]);
  const ids = groups.flatMap(g => g.items.map(i => i.id)), done = ids.filter(i => project.checklist[i]).length;
  const edit = (checklist: Record<string, boolean>) => useSession.getState().edit(p => ({ ...p, checklist }));
  return (
    <>
      <div className="group">
        <div className="row between" style={{ fontSize: 14, marginBottom: 8 }}><b style={{ fontWeight: 550 }}>{done === ids.length ? 'Checklist complete' : `${done} of ${ids.length} complete`}</b>{done > 0 && <button className="btn small" onClick={() => edit({})}>Reset</button>}</div>
        <div className="meter"><i style={{ width: `${(done / ids.length) * 100}%` }} /></div>
      </div>
      {groups.map(g => (
        <div className="group" key={g.title}><h3>{g.title}</h3>{g.items.map(i => (
          <button key={i.id} className="tick" role="checkbox" aria-checked={!!project.checklist[i.id]} onClick={() => edit({ ...project.checklist, [i.id]: !project.checklist[i.id] })}><i><Check /></i><span>{i.text}</span></button>
        ))}</div>
      ))}
    </>
  );
}

function Log() {
  const project = useSession(s => s.project)!, arc = project.ruleSet === 'arc2027';
  const [alt, setAlt] = useState<number | ''>(''), [dur, setDur] = useState<number | ''>(''), [eggs, setEggs] = useState(true), [official, setOfficial] = useState(false), [open, setOpen] = useState(!project.flights.length);
  const flights = [...project.flights].sort((a, b) => b.date.localeCompare(a.date));
  const score = (f: FlightRecord) => arcScore(f.altitudeFt, f.durationS, ARC.targetFt).total;
  const best = flights.filter(f => f.qualifying && f.eggsIntact).map(score).sort((a, b) => a - b).slice(0, 2);
  const add = () => {
    if (alt === '' || dur === '') return;
    const f: FlightRecord = { id: generateId(), date: new Date().toISOString(), altitudeFt: alt, durationS: dur, eggsIntact: eggs, qualifying: official, tempC: project.site.tempC, windMs: project.site.windMs, motorId: project.rocket.motorId, liftoffMassG: Math.round(massBudget(project.rocket, flightInput(project).electronicsG).liftoff) };
    useSession.getState().edit(p => ({ ...p, flights: [...p.flights, f] }));
    setAlt(''); setDur(''); setEggs(true); setOfficial(false); setOpen(false);
  };
  const calibrate = (f: FlightRecord) => {
    const cd = calibrateDrag(flightInput(project), f.altitudeFt);
    if (cd == null) { useApp.getState().say('This rocket could not reach that altitude with its current motor and mass. Check the flight setup and try again.'); return; }
    setRocket({ dragCd: cd }); useSession.getState().settle(); usePlayback.getState().reset();
    useApp.getState().say(`The drag coefficient is now ${cd.toFixed(3)}, which matches your ${f.altitudeFt} ft flight.`, { label: 'Undo', run: useSession.getState().undo });
  };
  return (
    <>
      {arc && (
        <div className="score">
          <span className="big">{best.length === 2 ? (best[0] + best[1]).toFixed(1) : `${best.length} of 2`}</span>
          <p>{best.length === 2 ? 'This is the combined score of your best two qualifying flights. The 100 teams with the lowest totals advance to the National Finals.' : `Log ${best.length ? 'one more qualifying flight' : 'two qualifying flights'} with unbroken eggs to see your combined score.`}</p>
        </div>
      )}
      <div className="group">
        {open ? (
          <div className="stack">
            <h3 style={{ marginBottom: 0 }}>Add a flight</h3>
            <div className="two"><NumberField label="Altitude" value={alt} unit="ft" min={0} max={20000} onChange={setAlt} /><NumberField label="Flight duration" value={dur} unit="s" min={0} max={900} onChange={setDur} /></div>
            {project.rocket.eggCount > 0 && <div className="row between" style={{ fontSize: 14 }}><span>Eggs were unbroken</span><Switch label="Eggs were unbroken" on={eggs} onChange={setEggs} /></div>}
            {arc && <div className="row between" style={{ fontSize: 14 }}><span>Official qualifying flight</span><Switch label="Official qualifying flight" on={official} onChange={setOfficial} /></div>}
            <button className="btn primary" disabled={alt === '' || dur === ''} onClick={add}>Save flight</button>
          </div>
        ) : <button className="btn wide" onClick={() => setOpen(true)}><Plus />Add a flight</button>}
      </div>
      {flights.map(f => (
        <div className="group" key={f.id}>
          <div className="row between"><h3 style={{ margin: 0 }}>{feet(f.altitudeFt)}, {f.durationS} s</h3><button className="icon-btn small" aria-label="Delete this flight" onClick={() => { useSession.getState().edit(p => ({ ...p, flights: p.flights.filter(x => x.id !== f.id) })); useApp.getState().say('Flight deleted', { label: 'Undo', run: useSession.getState().undo }); }}><Trash2 /></button></div>
          <p className="muted" style={{ fontSize: 13 }}>{new Date(f.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, {f.motorId}{f.liftoffMassG ? `, ${f.liftoffMassG} g` : ''}{f.windMs != null ? `, ${Math.round(f.windMs * 2.23694)} mph wind` : ''}</p>
          <p style={{ margin: '4px 0 8px' }}>{arc ? (f.eggsIntact ? `${score(f).toFixed(1)} points${f.qualifying ? ', qualifying' : ''}` : 'No score because an egg cracked') : f.eggsIntact ? '' : 'An egg cracked'}</p>
          <button className="btn small" onClick={() => calibrate(f)}>Use to calibrate the simulation</button>
        </div>
      ))}
      {!flights.length && <p className="muted" style={{ fontSize: 13 }}>After you log a real flight, you can use it to calibrate the drag in the simulation so that your next prediction is more accurate.</p>}
    </>
  );
}

const FLY: { id: FlyTab; label: string }[] = [{ id: 'simulate', label: 'Setup' }, { id: 'motors', label: 'Motors' }, { id: 'preflight', label: 'Checklist' }, { id: 'log', label: 'Log' }];

export default function LeftSidebar() {
  const mode = useApp(s => s.mode), fly = useApp(s => s.flyTab), up = useApp(s => s.sheet === 'left');
  return (
    <aside className={`panel left${up ? ' up' : ''}`} aria-label={mode === 'rocket' ? 'Airframe' : mode === 'fly' ? 'Flight setup' : 'Parts'}>
      {mode === 'rocket' ? <Airframe /> : mode === 'fly' ? (
        <>
          <Tabs label="Flight" items={FLY} value={fly} onChange={id => useApp.setState({ flyTab: id })} />
          <div className="panel-body" role="tabpanel" key={fly}>{fly === 'simulate' ? <Simulate /> : fly === 'motors' ? <Motors /> : fly === 'preflight' ? <Preflight /> : <Log />}</div>
        </>
      ) : <ComponentLibrary />}
    </aside>
  );
}
