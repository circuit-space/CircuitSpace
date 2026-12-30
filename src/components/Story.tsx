import { Component, Fragment, lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowDown, Check, CircleAlert, Wand2 } from 'lucide-react';
import { TEMPLATES } from '../templates';
import { ARC, massBudget } from '../rocket/config';
import { stability } from '../rocket/aero';
import { runChecks } from '../validation/rules';
import { useApp } from '../state/appStore';
import { place, useStory, type Beat } from '../state/storyStore';
import { Count, useSeen } from './motion';
import { EggPair, shot } from './bits';

const StoryScene = lazy(() => document.fonts.load('600 20px "Archivo Variable"').catch(() => null).then(() => import('../scene/StoryScene')));
class Quiet extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const clamp = (v: number) => Math.max(0, Math.min(1, v)), smooth = (v: number) => v * v * (3 - 2 * v);
/** Everything shown here is worked out from this template, the same way the app does it. */
function useFacts() {
  return useMemo(() => {
    const project = TEMPLATES.find(t => t.id === 'tpl-basic-logger')!.create(), sheet = project.sheets[0], { analysis } = runChecks(project);
    const imu = sheet.components.find(c => c.definitionId === 'imu_6dof')!, loose = sheet.wires.filter(w => w.pinA?.componentId !== imu.id && w.pinB?.componentId !== imu.id);
    const issue = runChecks({ ...project, sheets: [{ ...sheet, wires: loose }] }).issues.find(i => i.severity === 'error')!, passed = runChecks(project);
    return { project, issue, parts: sheet.components.length, wires: sheet.wires.length, grams: analysis.totalMassGrams, ma: analysis.totalNominalCurrentMa, hours: analysis.estimatedRuntimeHours ?? 0, liftoff: massBudget(project.rocket, analysis.totalMassGrams).liftoff, calibers: stability(project.rocket, analysis.totalMassGrams).calibers, clean: passed.issues.every(i => i.severity !== 'error') };
  }, []);
}

const words = (text: string) => text.split(' ').map((w, i) => <Fragment key={i}><span className="word" style={{ '--i': i } as CSSProperties}><span>{w}</span></span>{' '}</Fragment>);

function Chapter({ title, text, tall, name, children }: { title: string; text: string; tall: number; name: string; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), on = useSeen(ref, { margin: '-24% 0px -24% 0px' });
  return (
    <section className="chapter" data-panel={name} style={{ '--tall': tall } as CSSProperties} aria-label={title}>
      <div className="say"><div className="wrap"><div ref={ref} className="words" data-on={on}>
        <h2>{title}</h2><p>{text}</p>{children && <div className="extra">{children}</div>}
      </div></div></div>
    </section>
  );
}

/** The mistake in the third part of the story. It is repaired as the page moves on, or by pressing the button. */
function Repair({ title, message, label }: { title: string; message: string; label: string }) {
  const beat = useStory(s => s.beat), mended = useStory(s => s.mended), done = mended || beat === 'fixed' || beat === 'power';
  return (
    <div className="repair" data-done={done} aria-live="polite">
      <div className="bad" aria-hidden={done}>
        <CircleAlert aria-hidden="true" /><div><b>{title}</b><p>{message}</p><button className="btn small" tabIndex={done ? -1 : 0} onClick={() => useStory.setState({ mended: true })}><Wand2 aria-hidden="true" />{label}</button></div>
      </div>
      <div className="good" aria-hidden={!done}><EggPair mood={done ? 'happy' : 'calm'} size={38} /><div><b>Ready to build</b><p>Your design passed every check.</p></div><Check aria-hidden="true" /></div>
    </div>
  );
}

/** Pictures of the same scene, for computers that cannot show it in 3D. */
const STILLS: [string, Beat[]][] = [['hero', ['hero']], ['build', ['build', 'fixed']], ['check', ['broken']], ['power', ['power']], ['fit', ['fit', 'launch']]];

const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div><dt>{label}</dt><dd>{children}</dd></div>;

/** The top of the home page. One 3D scene stays on screen while the words scroll past it. */
export function Story({ hero }: { hero: ReactNode }) {
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), flatApp = useApp(s => s.flat), [failed, setFailed] = useState(false), flat = flatApp || failed;
  const f = useFacts(), beat = useStory(s => s.beat), drawn = useStory(s => s.drawn), live = useSeen(stage, { margin: '10% 0px' });
  const beats = (want: Beat[]) => want.includes(beat);

  useEffect(() => {
    const el = root.current!, scroller = el.closest('.home')!, panels = Array.from(el.querySelectorAll<HTMLElement>('[data-panel]'));
    useStory.setState({ beat: 'hero', mended: false, drawn: false });
    const read = () => {
      const vh = scroller.clientHeight, mid = vh / 2, rects = panels.map(p => p.getBoundingClientRect());
      place.q = rects.map(r => clamp((mid - r.top) / r.height));
      place.at = rects.slice(0, -1).reduce((n, r) => n + smooth(clamp(0.5 - (r.bottom - mid) / (vh * 0.95))), 0);
      place.out = clamp(2 - el.getBoundingClientRect().bottom / vh);
      const a = place.at, next: Beat = place.out > 0.02 ? 'launch' : a > 3.5 ? 'fit' : a > 2.5 ? 'power' : a > 1.5 ? (place.q[2] < 0.6 ? 'broken' : 'fixed') : a > 0.12 ? 'build' : 'hero';
      const s = useStory.getState(); if (s.beat !== next) s.set(next === 'build' ? { beat: next, mended: false } : { beat: next });
    };
    read();
    scroller.addEventListener('scroll', read, { passive: true }); window.addEventListener('resize', read);
    return () => { scroller.removeEventListener('scroll', read); window.removeEventListener('resize', read); };
  }, [flat]);

  return (
    <div className="story" ref={root} data-beat={beat} data-flat={flat} data-drawn={drawn || flat}>
      <div className="story-stage" ref={stage}>
        {flat && STILLS.map(([n, on]) => <img key={n} className="story-still" data-on={beats(on)} src={shot(`still-${n}`)} alt="" />)}
        {!flat && <Quiet onFail={() => setFailed(true)}><Suspense fallback={null}><StoryScene project={f.project} grams={f.grams} live={live} /></Suspense></Quiet>}
        <i className="veil" aria-hidden="true" />
      </div>
      <div className="story-panels">
        <header className="hero" data-panel="hero">{hero}<a className="onward" href="#features" aria-label="Scroll to the features" onClick={e => { e.preventDefault(); root.current?.querySelector('[data-panel="build"]')?.scrollIntoView(); }}><ArrowDown aria-hidden="true" /></a></header>
        <span id="features" className="mark" />
        <Chapter name="build" tall={250} title="Build with real parts at their real size" text="Choose a part from the library and CircuitSpace places it on the sled and connects its power, ground and data wires. You can move anything or draw your own wires.">
          <dl className="figures"><Fact label="Parts on this sled"><Count to={f.parts} run={beats(['build'])} /></Fact><Fact label="Wires"><Count to={f.wires} run={beats(['build'])} /></Fact><Fact label="Total mass"><Count to={f.grams} run={beats(['build'])} unit=" g" /></Fact></dl>
        </Chapter>
        <Chapter name="check" tall={210} title="Find mistakes before you solder" text="Every time you make a change, CircuitSpace checks your wiring, voltages, battery life, fit and ARC rules. It explains each problem in plain language and suggests a fix.">
          <Repair title={f.issue.title} message={f.issue.message} label={f.issue.fix?.label ?? 'Connect wires'} />
        </Chapter>
        <Chapter name="power" tall={190} title="See the circuit work before you build it" text="Turn on the power to watch current move through the wires. CircuitSpace calculates the voltage at every part and how long your battery will last.">
          <dl className="figures"><Fact label="Battery life"><Count to={f.hours} digits={1} run={beats(['power'])} unit=" hours" /></Fact><Fact label="Current"><Count to={f.ma} run={beats(['power'])} unit=" mA" /></Fact></dl>
        </Chapter>
        <Chapter name="fit" tall={210} title="Check the fit inside your rocket" text="Your sled is modeled inside the rocket it will fly in, so you know whether everything fits, how much the finished rocket weighs and whether it will fly straight.">
          <dl className="figures"><Fact label="Liftoff mass"><Count to={f.liftoff} run={beats(['fit'])} unit={` of ${ARC.maxMassG} g`} /></Fact><Fact label="Stability"><Count to={f.calibers} digits={1} run={beats(['fit'])} unit=" calibers" /></Fact></dl>
        </Chapter>
      </div>
    </div>
  );
}
export { words };
