import { useEffect, useRef, useState } from 'react';
import { Check, X } from 'lucide-react';
import { MISSION_BY_ID, MISSIONS, type Mission } from '../missions';
import { newProject } from '../projects/migrate';
import { openProject } from '../nav';
import { useApp, useSolution } from '../state/appStore';
import { usePlayback } from '../state/flightStore';
import { useSession } from '../state/sessionStore';
import { placeFromLibrary } from './ComponentLibrary';
import { Dialog, shot } from './bits';

export function startMission(m: Mission) {
  void openProject(newProject(m.name, m.ruleSet), { fresh: true, then: () => useApp.getState().set({ mission: m.id }) });
}

export function MissionPicker() {
  return (
    <Dialog title="Tutorials" onClose={() => useApp.getState().set({ mission: null })}>
      <p style={{ fontSize: 15, color: 'var(--ink-2)', marginBottom: 14 }}>Each tutorial opens a new design and walks you through it one step at a time. The design you have open is already saved.</p>
      <div className="stack">{MISSIONS.map(m => (
        <button key={m.id} className="motor" style={{ padding: 16, gridTemplateColumns: '88px 1fr', columnGap: 16 }} onClick={() => startMission(m)}>
          <img src={shot(`build-${m.id}`)} alt="" width={88} height={66} style={{ gridRow: 'span 3', objectFit: 'contain' }} />
          <b style={{ font: '600 17px/1.2 var(--display)' }}>{m.name}</b><span style={{ gridColumn: 2, color: 'var(--ink-2)' }}>{m.blurb}</span><small style={{ gridColumn: 2 }}>{m.steps.length} steps</small>
        </button>
      ))}</div>
    </Dialog>
  );
}

/** Watches the design and completes each step when it is really done. */
export function Coach() {
  const mission = MISSION_BY_ID[useApp(s => s.mission) ?? ''];
  const project = useSession(s => s.project), report = useSession(s => s.report);
  const mode = useApp(s => s.mode), power = useApp(s => s.power), shell = useApp(s => s.shell), flightCamera = useApp(s => s.flightCamera), sol = useSolution();
  const flightT = usePlayback(s => Math.floor(s.t * 4) / 4);
  const [at, setAt] = useState(0);
  const which = useRef(mission?.id);
  if (which.current !== mission?.id) { which.current = mission?.id; if (at) setAt(0); }
  const step = mission?.steps[at], ok = !!step && !!project && step.done({ project, report, mode, power, shell, flightCamera, sol, flightT });
  useEffect(() => {
    if (!ok) return;
    const t = window.setTimeout(() => setAt(i => i + 1), 750);
    return () => window.clearTimeout(t);
  }, [ok, at]);
  if (!mission || !project) return null;
  const leave = () => useApp.getState().set({ mission: null });
  const over = at >= mission.steps.length;
  return (
    <section className="coach" aria-label={`Tutorial: ${mission.name}`}>
      <div className="row" style={{ marginBottom: 10 }}>
        <div className="pips" aria-label={over ? 'Finished' : `Step ${at + 1} of ${mission.steps.length}`}>{mission.steps.map((s, i) => <i key={s.title} className={i < at || (i === at && ok) ? 'done' : i === at ? 'now' : ''} />)}</div>
        <button className="icon-btn small" aria-label="Close the tutorial" onClick={leave}><X /></button>
      </div>
      <div aria-live="polite" className="turn" key={at}>
        {over ? <><h3>You finished the tutorial</h3><p>This design is saved to your account, so you can keep working on it or move on to the next tutorial.</p><div className="row" style={{ marginTop: 12 }}><button className="btn small primary" onClick={leave}>Keep working on this design</button><button className="btn small" onClick={() => useApp.getState().set({ mission: 'pick' })}>See all tutorials</button></div></>
          : <><h3 className="row">{ok && <Check size={18} strokeWidth={2.5} color="var(--good)" />}{step!.title}</h3><p>{step!.text}</p>{step!.add && !ok && <button className="btn small" style={{ marginTop: 10 }} onClick={() => step!.add!.split(',').forEach(id => placeFromLibrary(id))}>Add {step!.add.includes(',') ? 'these parts' : 'this part'} for me</button>}</>}
      </div>
    </section>
  );
}
