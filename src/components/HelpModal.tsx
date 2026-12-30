import { ARC } from '../rocket/config';
import { useApp } from '../state/appStore';
import { Dialog } from './bits';

const mac = typeof navigator !== 'undefined' && /Mac|iP/.test(navigator.platform);
const mod = mac ? '⌘' : 'Ctrl';
const KEYS: [string, string[]][] = [
  ['Search', [mod, 'K']], ['Undo', [mod, 'Z']], ['Redo', [mod, '⇧', 'Z']], ['Duplicate', [mod, 'D']], ['Delete', ['⌫']], ['Rotate 90°', ['R']],
  ['Zoom to selection', ['F']], ['Reset view', ['H']], ['Top view', ['T']], ['Flip the sled', ['B']], ['Turn power on or off', ['P']], ['Launch or pause', ['Space']],
  ['Build, Schematic, Rocket, Flight', ['1', '2', '3', '4']], ['Cancel or deselect', ['Esc']],
];

export default function HelpModal() {
  return (
    <Dialog title="Help" wide onClose={() => useApp.getState().set({ help: false })}>
      <div className="stack" style={{ gap: 20 }}>
        <div className="keys" style={{ gap: '14px 32px' }}>
          {[['Adding parts', 'Click a part in the list to place it on the sled and connect the wires it needs. You can also drag it from the list to the exact spot where you want it.'], ['Connecting wires', 'Click a pin and drag to another pin to connect them. While you drag, pins that are safe to connect are marked with a green ring.'], ['Moving the view', 'Drag the background to rotate the view, scroll to zoom in and out, and drag with the right mouse button to pan.'], ['Testing the circuit', 'Turn on the power and click the switches to see how the circuit behaves. Lights and screens respond the way they would on the real board.'], ['Fitting the rocket', 'The Rocket view shows your electronics inside the airframe, along with the total mass and the stability margin. You can change the size of the tubes and fins there.'], ['Simulating a flight', 'In the Flight view, tune the rocket for your target altitude and press Launch. After a real flight, add it to the log to make the simulation more accurate.'], ['Working with a team', 'Click Share to invite teammates or add a design to your team. You can edit the same design at the same time and leave notes on individual parts.'], ['Sharing publicly', 'Turn on the public link to let anyone view a design without an account. People with the link can look around and run a flight, but they cannot make changes.']].map(([t, d]) => <section key={t}><h3 style={{ fontSize: 16 }}>{t}</h3><p style={{ fontSize: 14, color: 'var(--ink-2)' }}>{d}</p></section>)}
        </div>
        <section><h3 style={{ fontSize: 16, marginBottom: 4 }}>Keyboard shortcuts</h3><div className="keys">{KEYS.map(([t, k]) => <div key={t}><span>{t}</span><span>{k.map(x => <kbd key={x}>{x}</kbd>)}</span></div>)}</div></section>
        <section><h3 style={{ fontSize: 16 }}>Where our numbers come from</h3><p style={{ fontSize: 14, color: 'var(--ink-2)' }}>The ARC checks are based on the <a href={ARC.rulesUrl} target="_blank" rel="noreferrer">2027 rules</a> and the <a href={ARC.handbookUrl} target="_blank" rel="noreferrer">team handbook</a>, and motor data comes from the <a href={ARC.motorsUrl} target="_blank" rel="noreferrer">NAR approved motor list</a>. Stability is calculated with the Barrowman method. Motor casing mass, thrust curves and any part figures marked as typical are estimates, so you should always weigh your finished rocket and test it before a scored flight. CircuitSpace is not affiliated with ARC, AIA or NAR.</p></section>
      </div>
    </Dialog>
  );
}
