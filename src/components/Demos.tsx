import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { CATALOG } from '../catalog';
import { TEMPLATES } from '../templates';
import type { RocketConfig } from '../types';
import { boardOf } from '../rocket/config';
import { stability } from '../rocket/aero';
import { burnTimeS, MOTOR_BY_ID, MOTORS, thrustAt } from '../rocket/motors';
import { preflight } from '../rocket/preflight';
import { WIRE_COLORS } from '../electrical/autowire';
import { cutList } from '../electrical/harness';
import { runChecks } from '../validation/rules';
import { SchematicDrawing } from '../editor/drawing';
import { calm, Count, Reveal, useBeats, useNarrow, useSeen } from './motion';
import { EggFace, hours, PartArt, Slider, Switch } from './bits';

const make = (id: string) => TEMPLATES.find(t => t.id === id)!.create();

/** Text that appears a letter at a time. Readers and searches get the whole sentence at once. */
export function Typed({ text, run }: { text: string; run: boolean }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!run) { setN(0); return; }
    if (calm()) { setN(text.length); return; }
    const t = window.setInterval(() => setN(v => { if (v >= text.length) window.clearInterval(t); return Math.min(text.length, v + 1); }), 34);
    return () => window.clearInterval(t);
  }, [run, text]);
  return <span className="typed"><span className="sr">{text}</span><span aria-hidden="true">{text.slice(0, n)}<i data-on={run && n < text.length} /></span><span className="rest" aria-hidden="true">{text.slice(n)}</span></span>;
}

function Tile({ title, text, className = '', children }: { title: string; text: string; className?: string; children: (on: boolean) => ReactNode }) {
  const ref = useRef<HTMLLIElement>(null), on = useSeen(ref, { margin: '0px 0px -12% 0px' });
  return <li ref={ref} className={`tile ${className}`} data-on={on}><div className="art">{children(on)}</div><h3>{title}</h3><p>{text}</p></li>;
}

const SHELF = ['fw_gps', 'flight_computer', 'lipo_2s', 'telemetry_radio', 'imu_9dof', 'micro_servo', 'jl_alt2', 'buzzer', 'data_logger', 'screw_switch', 'am_easymini', 'esp32_mcu', 'baro_altimeter', 'pf_stratologger', 'alkaline_9v', 'rp2040_mcu', 'jl_chute_release', 'led_indicator', 'pf_pnut', 'terminal_block_4', 'power_switch', 'arduino_nano'];
const NAMES = Object.fromEntries(CATALOG.map(d => [d.id, d.name]));
function Shelf() {
  const half = SHELF.length / 2, row = (ids: string[]) => [0, 1].map(k => <span key={k} aria-hidden={k === 1}>{ids.map(id => <i key={id}><PartArt id={id} size={104} /><b>{NAMES[id]}</b></i>)}</span>);
  return <div className="shelf"><div>{row(SHELF.slice(0, half))}</div><div>{row(SHELF.slice(half))}</div></div>;
}

function Thrust({ on }: { on: boolean }) {
  const ref = useRef<HTMLDivElement>(null), at = useBeats(ref, [2600, 2600, 2600]), ids = ['F32T', 'F67W', 'F44W'], W = 320, H = 150;
  const curves = useMemo(() => ids.map(id => { const m = MOTOR_BY_ID[id], T = burnTimeS(m), pts = Array.from({ length: 64 }, (_, i) => [(i / 63) * T, i === 63 ? 0 : thrustAt(m, (i / 63) * T)]); return { m, d: pts.map(([t, n], i) => `${i ? 'L' : 'M'}${((t / 2.6) * W).toFixed(1)} ${(H - (n / 105) * H).toFixed(1)}`).join('') }; }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const now = curves[at].m;
  return (
    <div className="thrust" ref={ref}>
      <div className="read"><b>{now.maker} {now.id}</b><span>{Math.round(now.impulseNs)} Ns in {burnTimeS(now).toFixed(1)} seconds</span></div>
      <svg viewBox={`-2 -4 ${W + 4} ${H + 8}`} aria-hidden="true"><path className="base" d={`M0 ${H}H${W}`} />{curves.map((c, i) => <path key={c.m.id} pathLength={1} className={i === at && on ? 'now' : ''} d={c.d} />)}</svg>
    </div>
  );
}

/** The rocket from the side, drawn from its measurements, with its balance point worked out live. */
function Balance() {
  const p = useMemo(() => make('tpl-basic-logger'), []), grams = useMemo(() => runChecks(p).analysis.totalMassGrams, [p]), ref = useRef<HTMLDivElement>(null), seen = useSeen(ref);
  const [g, setG] = useState(0), touched = useRef(false), r: RocketConfig = { ...p.rocket, ballastG: g }, s = stability(r, grams);
  useEffect(() => {
    if (!seen || touched.current) return;
    if (calm()) { setG(90); return; }
    let raf = 0; const t0 = performance.now();
    const step = (now: number) => { if (touched.current) return; const t = (now - t0) / 1000; setG(Math.round(60 - 60 * Math.cos(t * 0.9))); raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [seen]);
  const N = r.noseLengthMm, U = N + r.upperLengthMm, T = U + r.transitionLengthMm, L = T + r.lowerLengthMm, a = r.upperOdMm / 2, b = r.lowerOdMm / 2, cy = 110, f0 = L - r.finRootMm - 8;
  const fin = (k: number) => `M${f0} ${cy + k * b}L${f0 + r.finSweepMm} ${cy + k * (b + r.finSpanMm)}h${r.finTipMm}L${f0 + r.finRootMm} ${cy + k * b}Z`;
  const Mark = ({ x, name, cls }: { x: number; name: string; cls: string }) => <g className={cls} style={{ transform: `translateX(${x}px)` }}><path d={`M0 ${cy}V206`} /><circle cy={cy} r={11} /><circle cy={cy} r={4} className="dot" /><text y={232} textAnchor="middle">{name}</text></g>;
  return (
    <div className="balance" ref={ref}>
      <svg viewBox={`-6 0 ${L + 12} 244`} role="img" aria-label={`Center of gravity ${Math.round(s.cgMm)} mm from the nose and center of pressure ${Math.round(s.cpMm)} mm from the nose`}>
        <path className="fin" d={fin(-1)} /><path className="fin" d={fin(1)} />
        <path className="tube" d={`M${N} ${cy - a}H${U}L${T} ${cy - b}H${L}V${cy + b}H${T}L${U} ${cy + a}H${N}Z`} /><path className="band" d={`M${U} ${cy - a}L${T} ${cy - b}V${cy + b}L${U} ${cy + a}Z`} />
        <path className="nose" d={`M0 ${cy}C${N * 0.34} ${cy - a * 0.8} ${N * 0.7} ${cy - a} ${N} ${cy - a}V${cy + a}C${N * 0.7} ${cy + a} ${N * 0.34} ${cy + a * 0.8} 0 ${cy}Z`} />
        <path className="span" d={`M${s.cgMm} 206H${s.cpMm}`} /><Mark x={s.cgMm} name="Center of gravity" cls="cg" /><Mark x={s.cpMm} name="Center of pressure" cls="cp" />
      </svg>
      <div className="controls"><Slider label="Nose weight" min={0} max={120} value={g} format={v => `${v} g`} onChange={v => { touched.current = true; setG(v); }} /><div className="read"><span>Stability margin</span><b>{s.calibers.toFixed(1)} calibers</b></div></div>
    </div>
  );
}

function Cell({ on }: { on: boolean }) {
  const life = useMemo(() => {
    const p = make('tpl-imu-telemetry'), s = p.sheets[0], radio = s.components.find(c => c.definitionId === 'telemetry_radio')!.id;
    const off = { ...s, components: s.components.filter(c => c.id !== radio), wires: s.wires.filter(w => w.pinA?.componentId !== radio && w.pinB?.componentId !== radio) };
    return { on: runChecks(p).analysis.estimatedRuntimeHours!, off: runChecks({ ...p, sheets: [off] }).analysis.estimatedRuntimeHours! };
  }, []);
  const [radio, setRadio] = useState(true), touched = useRef(false), h = radio ? life.on : life.off;
  useEffect(() => { if (!on || touched.current || calm()) return; const t = window.setInterval(() => { if (!touched.current) setRadio(r => !r); }, 2800); return () => window.clearInterval(t); }, [on]);
  return (
    <div className="cell">
      <div className="read"><b><Count to={h} digits={1} run={on} unit=" hours" /></b><span>{radio ? 'With the radio on' : 'With the radio off'}</span></div>
      <div className="pack" role="img" aria-label={`The battery lasts ${hours(h)}`}><i style={{ transform: `scaleX(${on ? h / 3.4 : 0})` }} /></div>
      <label><span>Telemetry radio</span><Switch on={radio} label="Telemetry radio" onChange={v => { touched.current = true; setRadio(v); }} /></label>
    </div>
  );
}

function Cuts() {
  const rows = useMemo(() => { const p = make('tpl-imu-telemetry'), all = cutList(p.sheets[0], boardOf(p)), seen = new Map<string, number>(); return all.filter(c => { const n = seen.get(c.role) ?? 0; seen.set(c.role, n + 1); return n < 1; }).slice(0, 5); }, []);
  const top = Math.max(...rows.map(r => r.cutMm));
  return <ul className="cuts">{rows.map((c, i) => <li key={c.id} style={{ '--i': i, '--k': c.cutMm / top, '--w': c.role === 'rx' ? 'var(--ink-3)' : WIRE_COLORS[c.role] } as CSSProperties}><span>{c.from} to {c.to}</span><b>{c.cutMm} mm</b><i /></li>)}</ul>;
}

function Ticks() {
  const items = useMemo(() => preflight(make('tpl-basic-logger')).find(g => g.title === 'On the launch pad')!.items.slice(0, 4), []), ref = useRef<HTMLUListElement>(null), at = useBeats(ref, [900, 1100, 1100, 1100, 3000]);
  return <ul className="ticks" ref={ref}>{items.map((x, i) => <li key={x.id} data-done={i < at}><i><Check aria-hidden="true" /></i><span>{x.text}</span></li>)}</ul>;
}

const Paper = () => {
  const sheet = useMemo(() => make('tpl-basic-logger').sheets[0], []), rows = useMemo(() => cutList(sheet, boardOf(make('tpl-basic-logger'))).slice(0, 6), [sheet]);
  return <div className="paper" aria-hidden="true"><div className="back"><b>Wire list</b>{rows.map(r => <p key={r.id}><span>{r.from} to {r.to}</span><span>{r.cutMm} mm</span></p>)}</div><div className="top"><b>ARC Flight Recorder</b><SchematicDrawing sheet={sheet} /></div></div>;
};

/** Everything else the app does, each shown working on a real design. */
export function Bento() {
  return (
    <ul className="bento">
      <Tile className="w8" title="Parts library" text={`Search ${CATALOG.length} parts, from batteries and sensors to the four altimeters approved for ARC scoring.`}>{() => <Shelf />}</Tile>
      <Tile className="w4" title="Battery life" text="Find out how long your battery will last and how much current each part uses.">{on => <Cell on={on} />}</Tile>
      <Tile className="w5" title="Motor comparison" text={`Compare all ${MOTORS.length} motors approved for ARC 2027 and see which ones can bring your rocket to its target altitude.`}>{on => <Thrust on={on} />}</Tile>
      <Tile className="w7" title="Mass and stability" text="See the liftoff mass, center of gravity and stability margin change as you edit your rocket.">{() => <Balance />}</Tile>
      <Tile className="w4" title="Wire cutting list" text="Get the length, gauge and color of every wire, including extra length for stripping the ends.">{() => <Cuts />}</Tile>
      <Tile className="w4" title="PDF build sheet" text="Print the schematic, wire list, parts list and test results to take with you to the workshop.">{() => <Paper />}</Tile>
      <Tile className="w4" title="Launch checklist" text="Follow a checklist written for your rocket, from charging the battery to recording the results.">{() => <Ticks />}</Tile>
    </ul>
  );
}

/** The end of the page: a rocket launches with two eggs on board, comes down under its parachute onto the rail it left, and goes again. */
export function LaunchField({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), rail = useRef<HTMLElement>(null), narrow = useNarrow();
  // The first launch waits until the rail itself is on screen, and the scene rests whenever it is out of view
  const on = useSeen(ref, { margin: '0px' }), begun = useSeen(rail, { once: true, margin: '0px' });
  const cloud = (x: number, y: number, s: number, d: number) => <g className="cloud" style={{ '--d': `${d}s` } as CSSProperties}><path transform={`translate(${x} ${y}) scale(${s})`} d="M-92 20C-104 20-112 11-110 1-108-9-98-14-89-12-84-30-66-39-50-33-40-53-12-59 6-46 18-37 23-26 22-16 34-26 53-23 60-9 78-13 92-2 91 9 90 16 84 20 76 20Z" /></g>;
  return (
    <section className="horizon" ref={ref} data-on={on} data-begun={begun} aria-labelledby="last-title">
      <svg className="scenery" viewBox={narrow ? '718 0 520 900' : '0 0 1440 900'} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        {cloud(250, 330, 1.15, 0)}{cloud(1190, 210, 1.5, -20)}{cloud(980, 440, 0.75, -9)}{cloud(90, 520, 0.7, -30)}
        <path className="far" d="M0 690C150 610 260 650 390 625S640 545 800 600 1040 660 1160 610 1360 580 1440 620V900H0Z" />
        <path className="mid" d="M0 750C120 700 300 690 470 725S820 770 980 720 1290 670 1440 705V900H0Z" />
        <g className="rail"><path d="M1090 742v-150" /><path d="M1062 748l28-20 28 20M1072 730h36" /></g>
        <g className="trail">{[0, 1, 2, 3, 4, 5, 6].map(i => <circle key={i} cx={1099 + (i % 2 ? 9 : -9) * (i / 3)} cy={742 - i * 13} r={27 - i * 2.4} style={{ '--i': i } as CSSProperties} />)}</g>
        <g transform="translate(1101 646)"><g className="fall"><g className="drift"><g className="sway">
          <g className="chute"><g transform="translate(0 -134)"><path className="cords" d="M-62 0L-1 82M-31 0L0 82M31 0L0 82M62 0L1 82" /><path className="canopy" d="M-62 0C-62-38-34-62 0-62S62-38 62 0C52-9 41-9 31 0 21-9 10-9 0 0-10-9-21-9-31 0-41-9-52-9-62 0Z" /><path className="gore" d="M-31 0C-31-32-18-56 0-62 18-56 31-32 31 0 21-9 10-9 0 0-10-9-21-9-31 0Z" /></g></g>
          <g className="hull"><g className="flare"><path d="M-6 74Q0 124 6 74Z" /></g><path className="tint" d="M-8 48L-21 74V84L-8 76ZM8 48L21 74V84L8 76Z" /><path fill="#fff" d="M-8-14H8V76H-8Z" /><path className="tint" d="M0-52C7-39 8-27 8-14H-8C-8-27-7-39 0-52Z" /><path d="M-8 14H8V20H-8Z" className="tint" /></g>
        </g></g></g></g>
        <g className="dust">{[-1, 1].map(i => <circle key={i} cx={1101 + i * 12} cy={736} r={13} style={{ '--i': i } as CSSProperties} />)}</g>
        {[['#f3e4cd', 1036], ['#d3a075', 1010]].map(([c, x], i) => <g key={c} transform={`translate(${x} 735)`}><g className="hop-x" style={{ '--i': i, '--in': `${1101 - Number(x)}px` } as CSSProperties}><g className="hop-y"><g className="cheer"><EggFace x={0} y={0} s={1.1} tint={String(c)} mood="happy" /></g></g></g></g>)}
        <path className="near" d="M0 830C200 780 420 800 660 822S1180 850 1440 798V900H0Z" />
      </svg>
      <i className="rail-mark" ref={rail} aria-hidden="true" />
      <Reveal className="wrap horizon-words">{children}</Reveal>
    </section>
  );
}
