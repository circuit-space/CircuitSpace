import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { TEMPLATES } from '../templates';
import { ARC, boardOf } from '../rocket/config';
import { footprint } from '../electrical/layout';
import { MISSIONS } from '../missions';
import { goTo } from '../nav';
import { useApp } from '../state/appStore';
import { inkOf } from '../cloud/account';
import { SchematicDrawing } from '../editor/drawing';
import { FlightCard } from './FlightCard';
import { startMission } from './Missions';
import { Me, show } from './People';
import { Templates } from './Templates';
import { Story, words } from './Story';
import { Bento, LaunchField, Typed } from './Demos';
import LaunchDemo from './LaunchDemo';
import { calm, flyMark, Reveal, tilt, useBeats, useGlider, useSeen } from './motion';
import { Logo, PartArt, plural, shot } from './bits';

/** Room left around a sled in its picture, in mm. Shots.tsx draws them the same way. */
export const AROUND = 12;
const RADIO = TEMPLATES.find(t => t.id === 'tpl-imu-telemetry')!.create(), BOARD = boardOf(RADIO);
const FULL = { w: BOARD.length + AROUND * 2, h: BOARD.width + AROUND * 2 };
const signUp = () => show({ kind: 'signin', mode: 'up' });
/** Set by the header, so its highlight goes straight to the section a link leads to. */
let aim: ((id: string) => void) | undefined;
const jump = (id: string) => (e: React.MouseEvent) => { e.preventDefault(); aim?.(id); document.getElementById(id)?.scrollIntoView(); };
const toTop = (e: React.MouseEvent) => { e.preventDefault(); flyMark(e.currentTarget); goTo('mine'); aim?.(''); document.querySelector('.home')?.scrollTo(0, 0); };

/** The telemetry board from above, at whatever size the screen can show. */
const BigBoard = ({ sizes, alt }: { sizes: string; alt: string }) => (
  <img src={shot('top-tpl-imu-telemetry-1600')} srcSet={`${shot('top-tpl-imu-telemetry-1600')} 1600w, ${shot('top-tpl-imu-telemetry-2880')} 2880w, ${shot('top-tpl-imu-telemetry')} ${FULL.w * 24}w`} sizes={sizes} alt={alt} loading="lazy" />
);

/** The same circuit twice. Drag the handle to go from one to the other. */
function Compare() {
  const [at, setAt] = useState(96), box = useRef<HTMLDivElement>(null), seen = useSeen(box, { once: true, margin: '0px 0px -34% 0px' }), held = useRef(false);
  // Show what the handle does once, then leave it to the visitor
  useEffect(() => {
    if (!seen || held.current) return;
    if (calm()) { setAt(54); return; }
    let raf = 0; const t0 = performance.now(), s = (v: number) => v * v * (3 - 2 * v);
    const step = (now: number) => {
      if (held.current) return;
      const t = Math.max(0, now - t0) / 1000;
      setAt(t < 1.7 ? 96 - 78 * s(t / 1.7) : 18 + 36 * s(Math.min(1, (t - 1.7) / 1.1)));
      if (t < 2.8) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [seen]);
  return (
    <section className="band" aria-labelledby="both-title">
      <div className="wrap split-head"><h2 id="both-title">Get a finished schematic for every board you build</h2><p>CircuitSpace draws the schematic as you add parts and wires, so the two always match. Drag the handle to compare both views of this telemetry board. You can export the schematic as an SVG or include it in a PDF build sheet.</p></div>
      <div className="wrap"><div className="wipe" ref={box} style={{ '--at': `${at}%` } as CSSProperties}>
        <div className="sheet-side"><SchematicDrawing sheet={RADIO.sheets[0]} /></div>
        <div className="mat-side"><BigBoard sizes="(max-width: 1248px) 92vw, 1130px" alt="A telemetry board seen from above, with a battery, a switch, two regulators, a flight computer, two sensors and a radio" /></div>
        <i className="edge" aria-hidden="true"><b /></i>
        <input type="range" min={3} max={97} value={at} aria-label="Compare the 3D board with its schematic" onChange={e => { held.current = true; setAt(Number(e.target.value)); }} />
      </div></div>
    </section>
  );
}

const PARTS: Record<string, string[]> = { 'first-light': ['alkaline_9v', 'screw_switch', 'led_indicator'], 'first-arc': ['pf_pnut', 'jl_chute_release', 'lipo_1s_150'], 'radio-link': ['lipo_2s_300', 'flight_computer', 'telemetry_radio'] };
function Tutorials() {
  return (
    <section className="wrap band" id="tutorials" aria-labelledby="guides-title">
      <div className="split-head"><h2 id="guides-title">Learn the basics with guided tutorials</h2><p>Each tutorial opens a new design and walks you through it one step at a time. You can start without any electronics experience, and every step is completed only when your circuit really works.</p></div>
      <ul className="lessons">{MISSIONS.map((m, i) => (
        <Reveal as="li" wait={i * 90} key={m.id}><button {...tilt} onClick={() => startMission(m)}>
          <span className="pic" aria-hidden="true">{(PARTS[m.id] ?? PARTS['first-arc']).map(id => <PartArt key={id} id={id} size={112} />)}</span>
          <b>{m.name}</b><span>{m.blurb}</span><small>{plural(m.steps.length, 'step')}</small>
        </button></Reveal>
      ))}</ul>
    </section>
  );
}

const SPOT = (id: string) => {
  const c = RADIO.sheets[0].components.find(x => x.definitionId === id)!, f = footprint(c, c.bench!.rot), x = FULL.w / 2 + c.bench!.u, y = FULL.h / 2 + c.bench!.v;
  return { x: (x / FULL.w) * 100, y: (y / FULL.h) * 100, w: ((f.w + 3) / FULL.w) * 100, h: ((f.d + 3) / FULL.h) * 100 };
};
const RADIO_AT = SPOT('telemetry_radio'), BRAIN = SPOT('flight_computer'), CELL = SPOT('lipo_2s_300');
/** Where each pointer is during the demo, in percent of the board. */
const PATHS = {
  Ethan: [{ x: 78, y: 112 }, { x: RADIO_AT.x + 4, y: RADIO_AT.y + 8 }, { x: RADIO_AT.x + 4, y: RADIO_AT.y + 8 }, { x: RADIO_AT.x + 7, y: RADIO_AT.y + 22 }, { x: CELL.x + 16, y: CELL.y + 22 }, { x: CELL.x + 16, y: CELL.y + 22 }, { x: CELL.x + 20, y: CELL.y + 30 }],
  Noah: [{ x: 30, y: 112 }, { x: BRAIN.x - 8, y: 88 }, { x: BRAIN.x + 3, y: BRAIN.y + 9 }, { x: CELL.x + 3, y: CELL.y + 6 }, { x: CELL.x + 3, y: CELL.y + 6 }, { x: CELL.x + 3, y: CELL.y + 6 }, { x: BRAIN.x + 3, y: BRAIN.y + 9 }],
};
/** Two people on one board, pointing, picking parts and leaving a note on the battery. */
function Together() {
  const ref = useRef<HTMLDivElement>(null), at = useBeats(ref, [900, 1300, 1300, 3000, 1300, 2600, 3400]);
  const box = (spot: typeof CELL, name: string, on: boolean) => <i className="held" data-on={on} style={{ left: `${spot.x - spot.w / 2}%`, top: `${spot.y - spot.h / 2}%`, width: `${spot.w}%`, height: `${spot.h}%`, color: inkOf(name) } as CSSProperties} />;
  const pointer = (name: 'Ethan' | 'Noah') => { const p = PATHS[name][at]; return <span className="pointer" data-side={p.x > 74 ? 'left' : 'right'} style={{ '--x': p.x, '--y': p.y, color: inkOf(name) } as CSSProperties}><svg viewBox="0 0 20 22" aria-hidden="true"><path d="M2 1.5 18 10.2 10.6 12 7.6 19.6Z" /></svg><b>{name}</b></span>; };
  return (
    <section className="wrap band duo" id="teams" aria-labelledby="team-title">
      <div className="words">
        <h2 id="team-title">Work on the same rocket as a team</h2>
        <p>Create a team for your school or club to keep all of its designs in one place. You can edit a design together at the same time, leave notes on individual parts and choose who can make changes.</p>
        <p>When a mentor or teacher wants to see your work, you can send a public link that opens without an account.</p>
        <button className="btn primary big" onClick={signUp}>Create a team</button>
      </div>
      <div className="stand" ref={ref}>
        <div className="shared"><BigBoard sizes="(max-width: 1020px) 88vw, 700px" alt="Two teammates working on one telemetry board" />
          {box(RADIO_AT, 'Ethan', at === 1 || at === 2)}{box(BRAIN, 'Noah', at === 2 || at === 6)}{box(CELL, 'Noah', at >= 3 && at <= 5)}
          <div className="thread" data-on={at >= 3 && at <= 6} data-done={at === 6} style={{ left: `${CELL.x - CELL.w / 2}%`, top: `${CELL.y - CELL.h / 2}%` }}>
            <p><b style={{ color: inkOf('Noah') }}>Noah</b><Typed text="Can we use a lighter battery here?" run={at >= 3} /></p>
            <p className="reply" data-on={at >= 5}><b style={{ color: inkOf('Ethan') }}>Ethan</b><Typed text="Yes, I will try a smaller one." run={at >= 5} /></p>
          </div>
          {pointer('Ethan')}{pointer('Noah')}
        </div>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  ['Is CircuitSpace free to use?', 'Yes. You can create an account and use every feature for free, including teams, shared designs and simulations.'],
  ['Do I need to know electronics before I start?', 'No. The first tutorial starts with a battery, a switch and an LED, and it explains each part as you add it. If something is connected incorrectly, CircuitSpace tells you what the problem is and how to fix it.'],
  ['Can I use it for rockets that are not part of ARC?', 'Yes. You can also design electronics for sport rockets and build a ground station that receives data during a flight. The ARC rules are only checked when you choose an ARC project.'],
  ['Do I need to install anything?', 'No. CircuitSpace runs in your web browser on Windows, Mac and Chromebook computers. It also works on phones and tablets, although a larger screen is easier to design on.'],
  ['How accurate is the flight simulation?', 'It is a good estimate for choosing a motor, delay and parachute, but it does not replace test flights. After a real flight, you can enter your results and CircuitSpace will adjust the drag so that its next prediction is closer.'],
  ['Who can see my designs?', 'Your designs are private until you share them. You can invite specific people, add a design to a team, or turn on a public link that lets anyone view it without making changes.'],
];

/** A footer link. A trace draws itself under the words and ends in a solder pad, like the one in the logo. */
const Wire = ({ to, out, go, children }: { to?: string; out?: string; go?: () => void; children: string }) => {
  const words = <span className="wire">{children}</span>;
  if (out) return <a href={out} target="_blank" rel="noreferrer">{words}<span className="away" aria-hidden="true"><ArrowUpRight /><ArrowUpRight /></span></a>;
  return to ? <a href={`#${to}`} onClick={jump(to)}>{words}</a> : <button onClick={go}>{words}</button>;
};

export function Foot() {
  const ref = useRef<HTMLElement>(null), seen = useSeen(ref, { once: true, margin: '0px 0px -48px 0px' });
  const front = !!useApp(s => s.screen === 'home') && !document.querySelector('.shop');
  return (
    <footer className="foot" ref={ref} data-seen={seen}><div className="wrap">
      <div className="cols">
        <div className="about">{front ? <a className="logo" href="/" title="Back to the top" onClick={toTop}><Logo /></a> : <span className="logo"><Logo /></span>}<p>A design and simulation tool for model rocket electronics, made for student rocketry teams.</p></div>
        {front && <nav aria-label="Product"><h3>Product</h3><Wire to="features">Features</Wire><Wire to="templates">Templates</Wire><Wire to="tutorials">Tutorials</Wire><Wire to="teams">Teams</Wire></nav>}
        <nav aria-label="ARC resources"><h3>ARC resources</h3><Wire out={ARC.rulesUrl}>2027 rules</Wire><Wire out={ARC.handbookUrl}>Team handbook</Wire><Wire out={ARC.motorsUrl}>Approved motors</Wire></nav>
        <nav aria-label="Support"><h3>Support</h3>{front && <Wire to="faq">Common questions</Wire>}<Wire go={() => useApp.getState().set({ help: true })}>Help</Wire><Wire go={() => show({ kind: 'privacy' })}>Privacy policy</Wire></nav>
      </div>
      <div className="legal"><p>© {new Date().getFullYear()} CircuitSpace. All rights reserved.</p><p>CircuitSpace is not affiliated with the American Rocketry Challenge, AIA or NAR.</p></div>
    </div></footer>
  );
}

const LINKS = [['features', 'Features'], ['templates', 'Templates'], ['tutorials', 'Tutorials'], ['teams', 'Teams'], ['faq', 'FAQ']];
/** Clear over the 3D scene and solid over the page. Its highlight follows the pointer and the section being read, and a trace along its edge shows how much of the page is left. */
function FrontNav() {
  const [over, setOver] = useState(true), [here, setHere] = useState(''), links = useGlider<HTMLDivElement>(here, true), bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const home = document.querySelector('.home'), sheet = home?.querySelector('.sheet');
    if (!home || !sheet) return;
    let going = false, idle = 0;
    const read = () => {
      const top = sheet.getBoundingClientRect().top, start = home.scrollTop + top;
      setOver(top > 32);
      bar.current?.style.setProperty('--read', String(Math.min(1, Math.max(0, (home.scrollTop - start) / Math.max(1, home.scrollHeight - home.clientHeight - start)))));
      if (going) return;
      const at = LINKS.map(([id]) => ({ id, y: document.getElementById(id)?.getBoundingClientRect().top ?? Infinity })).filter(l => l.y < innerHeight * 0.45).pop();
      setHere(at?.id === 'features' && top < innerHeight * 0.45 ? '' : at?.id ?? '');
    };
    const settle = () => { window.clearTimeout(idle); idle = window.setTimeout(() => { going = false; read(); }, 180); };
    const scrolled = () => { read(); if (going) settle(); };
    const taken = () => { going = false; };
    // While a link is being followed, the highlight waits there instead of stopping at every section on the way
    aim = id => { going = true; setHere(id); settle(); };
    read(); home.addEventListener('scroll', scrolled, { passive: true }); home.addEventListener('wheel', taken, { passive: true }); home.addEventListener('touchmove', taken, { passive: true });
    return () => { aim = undefined; window.clearTimeout(idle); home.removeEventListener('scroll', scrolled); home.removeEventListener('wheel', taken); home.removeEventListener('touchmove', taken); };
  }, []);
  return (
    <nav className="front-nav" ref={bar} data-over={over} aria-label="Main"><div className="wrap">
      <a className="logo" href="/" onClick={toTop}><Logo /></a>
      <div className="links glide" ref={links}>{LINKS.map(([id, name]) => <a key={id} className="link" href={`#${id}`} aria-current={here === id ? 'true' : undefined} onClick={jump(id)}>{name}</a>)}</div>
      <span style={{ flex: 1 }} /><Me /><button className="btn primary" onClick={signUp}>Sign up</button>
    </div><i className="read" aria-hidden="true" /></nav>
  );
}

export default function FrontPage({ children }: { children?: React.ReactNode }) {
  return (
    <>
      <FrontNav />
      <Story hero={<div className="wrap">
        {children && <div className="hero-note">{children}</div>}
        <h1 aria-label="Design and test your rocket’s electronics in 3D">{words('Design and test your rocket’s electronics in 3D')}</h1>
        <p className="lead">CircuitSpace helps student rocketry teams wire a flight computer, check it against the American Rocketry Challenge rules and simulate the launch before they build anything.</p>
        <div className="row"><button className="btn big invert" onClick={signUp}>Get started for free</button><button className="btn big glass" onClick={jump('features')}>See how it works</button></div>
      </div>} />
      <main className="sheet">
        <Compare />
        <section className="wrap band" aria-labelledby="fly-title">
          <div className="split-head"><h2 id="fly-title">See how your rocket will fly</h2><p>Choose a motor and launch your rocket in 3D to find out how high it goes, how long it stays in the air and how fast it lands. CircuitSpace can also find the ballast, delay and parachute size that bring it closest to your target.</p></div>
        </section>
        <LaunchDemo />
        <FlightCard />
        <section className="wrap band" id="templates" aria-labelledby="sleds-title">
          <div className="split-head"><h2 id="sleds-title">Start with a design that already works</h2><p>Each template is completely wired and passes every check. You can use one as it is, change it to fit your rocket or take it apart to learn how it works.</p></div>
          <Templates />
        </section>
        <Tutorials />
        <Together />
        <section className="wrap band" aria-labelledby="more-title">
          <h2 id="more-title">Everything you need from the first sketch to launch day</h2>
          <Bento />
        </section>
        <section className="wrap band faq" id="faq" aria-labelledby="faq-title">
          <h2 id="faq-title">Frequently asked questions</h2>
          <div>{FAQ.map(([q, a]) => <details key={q}><summary>{q}<ChevronDown aria-hidden="true" /></summary><p>{a}</p></details>)}</div>
        </section>
        <LaunchField>
          <h2 id="last-title">Start designing your rocket today</h2>
          <p>Create a free account to open a template, follow a tutorial or build your own design.</p>
          <button className="btn big invert" onClick={signUp}>Create a free account</button>
        </LaunchField>
      </main>
      <Foot />
    </>
  );
}
