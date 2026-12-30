import { crossfade } from './motion';
import { useEffect, useRef, useState } from 'react';
import { Check, LogOut } from 'lucide-react';
import { cloud, initials, inkOf, useAccount } from '../cloud/account';
import { lookOf, LOOKS, schemeOf, SCHEMES } from '../theme';
import { useApp, type Front } from '../state/appStore';
import { act } from './act';
import { Dialog, ROCKET, Switch, Tabs, TRACE } from './bits';

export const Avatar = ({ id, name, size = 28, title }: { id: string; name: string; size?: number; title?: string }) => (
  <span className="avatar" title={title ?? name} style={{ width: size, height: size, fontSize: size * 0.39, background: inkOf(id) }}>{initials(name)}</span>
);
export const show = (front: Front | null) => useApp.getState().set({ front });
const close = () => show(null);

/** Pick one of the accent colors. */
export function Swatches({ value, onChange, label }: { value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {SCHEMES.map(s => <button key={s.id} type="button" role="radio" aria-checked={value === s.id} onClick={() => onChange(s.id)}><i style={{ background: s.mat }}>{value === s.id && <Check />}</i>{s.name}</button>)}
    </div>
  );
}
const paint = (to: { look?: string; scheme?: string }) => { const a = useApp.getState(); crossfade(() => a.paint(to)); const { look, scheme } = useApp.getState(); if (useAccount.getState().me) void cloud().then(c => c.keepLook(look, scheme)); };
export function Appearance() {
  const look = useApp(s => s.look), scheme = useApp(s => s.scheme), theme = useApp(s => s.theme), at = lookOf(look), mat = schemeOf(scheme).mat;
  return (
    <div className="stack" style={{ gap: 24 }}>
      <div><h3 className="set-title">Theme</h3>
        <div className="looks" role="radiogroup" aria-label="Theme" key={theme}>
          {LOOKS.map(l => (
            <button key={l.id} type="button" role="radio" aria-checked={at === l.id} onClick={() => paint({ look: l.id })}>
              <span className="look" style={{ background: l.page }}><i style={{ background: l.card }}><b style={{ background: l.text, width: '58%' }} /><b style={{ background: l.line, width: '84%' }} /><b style={{ background: l.line, width: '70%' }} /><em style={{ background: mat }} /></i></span>{l.name}
            </button>
          ))}
        </div>
        <label className="row between" style={{ marginTop: 14 }}><span className="label" style={{ fontSize: 14 }}>Use my device setting</span><Switch label="Use my device setting" on={look === 'auto'} onChange={on => paint({ look: on ? 'auto' : at })} /></label>
      </div>
      <div><h3 className="set-title">Accent color</h3><Swatches label="Accent color" value={scheme} onChange={id => paint({ scheme: id })} /></div>
    </div>
  );
}

const Google = () => <svg viewBox="0 0 18 18" aria-hidden="true"><path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.2-.2-1.8H9v3.5h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.6Z" /><path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-2.9-2.2a5.4 5.4 0 0 1-8.1-2.9H1v2.3A9 9 0 0 0 9 18Z" /><path fill="#FBBC05" d="M4 10.7a5.4 5.4 0 0 1 0-3.4V5H1a9 9 0 0 0 0 8l3-2.3Z" /><path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.4 1.3L15 2.3A9 9 0 0 0 1 5l3 2.3A5.4 5.4 0 0 1 9 3.6Z" /></svg>;

const NO_NET = 'You appear to be offline. Check your connection and try again.';
function SignIn({ mode = 'up', why, then }: { mode?: 'in' | 'up'; why?: string; then?: () => void | Promise<void> }) {
  const [at, setAt] = useState(mode), [name, setName] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const me = useAccount(s => s.me), next = useRef(then);
  // Load now, so the Google window opens straight from the click
  useEffect(() => { void cloud().catch(() => setProblem(NO_NET)); }, []);
  useEffect(() => { if (!me) return; const run = next.current; next.current = undefined; close(); void run?.(); }, [me]);
  const go = async (run: (api: Awaited<ReturnType<typeof cloud>>) => Promise<unknown>) => {
    setBusy(true); setProblem('');
    try { const api = await cloud(); try { await run(api); } catch (e) { setProblem(api.explain(e) ?? ''); } } catch { setProblem(NO_NET); }
    setBusy(false);
  };
  const up = at === 'up';
  return (
    <Dialog title={up ? 'Create your free account' : 'Welcome back'} onClose={close} narrow>
      <p className="lead">{why ?? (up ? 'Save your designs, open them on any computer and share them with your team.' : 'Sign in to open your designs and teams.')}</p>
      <div className="stack" style={{ marginTop: 20 }}>
        <button className="btn line wide tall" disabled={busy} onClick={() => void go(a => a.signInGoogle())}><Google />{up ? 'Sign up with Google' : 'Sign in with Google'}</button>
        <p className="or"><span>or</span></p>
        <form className="stack" onSubmit={e => { e.preventDefault(); void go(a => (up ? a.signUp(name, email, password) : a.signInEmail(email, password))); }}>
          {up && <label className="field"><span>Name</span><input className="input tall" required maxLength={60} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label>}
          <label className="field"><span>Email</span><input className="input tall" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label className="field"><span>Password</span><input className="input tall" type="password" required minLength={6} autoComplete={up ? 'new-password' : 'current-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
          {problem && <p className="problem" role="alert">{problem}</p>}
          <button className="btn primary wide tall" disabled={busy}>{busy ? 'Please wait' : up ? 'Create account' : 'Sign in'}</button>
        </form>
        {!up && <button className="as-link small" style={{ justifySelf: 'center' }} onClick={() => { if (!email) { setProblem('Enter your email above and we will send you a link to reset your password.'); return; } void go(async a => { await a.resetPassword(email); useApp.getState().say('Check your email for a link to reset your password.'); }); }}>Forgot your password?</button>}
        <p className="muted small" style={{ textAlign: 'center' }}>{up ? 'Already have an account?' : 'New to CircuitSpace?'} <button className="as-link" onClick={() => { setAt(up ? 'in' : 'up'); setProblem(''); }}>{up ? 'Sign in' : 'Create an account'}</button></p>
        {up && <p className="muted small" style={{ textAlign: 'center' }}>If you are under 13, please ask a parent or teacher to create the account for you. Read our <button className="as-link" onClick={() => show({ kind: 'privacy' })}>privacy policy</button>.</p>}
      </div>
    </Dialog>
  );
}

function Account() {
  const me = useAccount(s => s.me), [tab, setTab] = useState<'you' | 'look'>('you'), [name, setName] = useState(me?.name ?? ''), [leaving, setLeaving] = useState(false), [password, setPassword] = useState(''), [busy, setBusy] = useState(false);
  if (!me) return null;
  return (
    <Dialog title="Settings" onClose={close} narrow>
      <Tabs<'you' | 'look'> label="Settings" items={[{ id: 'you', label: 'Account' }, { id: 'look', label: 'Appearance' }]} value={tab} onChange={setTab} />
      <div style={{ paddingTop: 20 }}>
        {tab === 'look' ? <Appearance /> : (
          <div className="stack" style={{ gap: 20 }}>
            <form className="row" style={{ alignItems: 'end' }} onSubmit={e => { e.preventDefault(); void act(a => a.rename(name), 'Name updated'); }}>
              <label className="field" style={{ flex: 1 }}><span>Name</span><input className="input" required maxLength={60} value={name} onChange={e => setName(e.target.value)} /></label>
              <button className="btn" disabled={!name.trim() || name.trim() === me.name}>Save</button>
            </form>
            <dl className="kv"><dt>Email</dt><dd>{me.email}</dd><dt>Sign-in method</dt><dd>{me.google ? 'Google' : 'Email and password'}</dd></dl>
            <div className="row"><button className="btn" onClick={() => void act(a => a.signOut())}><LogOut />Sign out</button><button className="btn" onClick={() => show({ kind: 'privacy' })}>Privacy policy</button></div>
            {leaving ? (
              <form className="stack danger" onSubmit={e => { e.preventDefault(); setBusy(true); void act(a => a.deleteAccount(password)).then(() => setBusy(false)); }}>
                <p>This permanently deletes your account, every design you own and any team where you are the only member.</p>
                {!me.google && <label className="field"><span>Confirm your password</span><input className="input" type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>}
                <div className="row"><button className="btn bad" disabled={busy}>{busy ? 'Deleting' : 'Delete my account'}</button><button type="button" className="btn" onClick={() => setLeaving(false)}>Cancel</button></div>
              </form>
            ) : <button className="as-link small" style={{ justifySelf: 'start' }} onClick={() => setLeaving(true)}>Delete my account</button>}
          </div>
        )}
      </div>
    </Dialog>
  );
}

const Privacy = () => (
  <Dialog title="Privacy policy" onClose={close}>
    <div className="stack prose">
      <h3>What we store</h3>
      <p>When you create an account, CircuitSpace stores your name, your email address, the designs you make, the teams you join and the notes you write on designs. This information is stored with Google Firebase.</p>
      <h3>How it is used</h3>
      <p>We use this information to save your work and to let you share it with the people you choose. CircuitSpace does not show ads, does not use tracking cookies and does not sell your information.</p>
      <h3>What other people can see</h3>
      <p>Your teammates can see your name, but they cannot see your email address. Your designs are private until you share them. If you turn on a public link, anyone who has the link can view that design along with the credit line you enter. They cannot see who worked on it or read its notes.</p>
      <h3>Deleting your information</h3>
      <p>You can delete a design, leave a team or delete your account at any time from Settings. When you delete your account, your designs are removed from our servers as well.</p>
    </div>
  </Dialog>
);

function Ask({ f }: { f: Extract<Front, { kind: 'ask' }> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={f.title} onClose={close} narrow>
      <p className="lead">{f.text}</p>
      <div className="row" style={{ marginTop: 20 }}><button data-autofocus className="btn bad" disabled={busy} onClick={async () => { setBusy(true); await f.run(); if (useApp.getState().front === f) close(); }}>{f.yes}</button><button className="btn" onClick={close}>Cancel</button></div>
    </Dialog>
  );
}

function Rename({ f }: { f: Extract<Front, { kind: 'rename' }> }) {
  const [name, setName] = useState(f.name), [busy, setBusy] = useState(false), clean = name.trim();
  const save = async (e: React.FormEvent) => { e.preventDefault(); if (!clean) return; if (clean !== f.name) { setBusy(true); await f.run(clean); } if (useApp.getState().front === f) close(); };
  return (
    <Dialog title="Rename design" onClose={close} narrow>
      <form className="stack" onSubmit={e => void save(e)}>
        <label className="field"><span>Name</span><input data-autofocus className="input tall" required maxLength={80} value={name} onChange={e => setName(e.target.value)} onFocus={e => e.target.select()} /></label>
        <div className="row"><button className="btn primary" disabled={busy || !clean}>Rename</button><button type="button" className="btn" onClick={close}>Cancel</button></div>
      </form>
    </Dialog>
  );
}

export function PeopleDialogs({ f }: { f: Front }) {
  switch (f.kind) {
    case 'signin': return <SignIn key={f.mode} mode={f.mode} why={f.why} then={f.then} />;
    case 'account': return <Account />;
    case 'colors': return <Dialog title="Appearance" onClose={close} narrow><Appearance /></Dialog>;
    case 'privacy': return <Privacy />;
    case 'rename': return <Rename f={f} />;
    case 'ask': return <Ask f={f} />;
    default: return null;
  }
}

/** Settings once signed in, or the way to sign in. */
export function Me() {
  const me = useAccount(s => s.me);
  return me ? <button className="me" aria-label="Settings" title="Settings" onClick={() => show({ kind: 'account' })}><Avatar id={me.id} name={me.name} size={30} title="Settings" /></button>
    : <button className="btn quiet" onClick={() => show({ kind: 'signin', mode: 'in' })}>Sign in</button>;
}
/** The logo while something loads: current runs along its trace to the solder pad. */
const Loader = () => <svg className="mark-art loader" width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><path className="trace" d={TRACE} /><path className="trace run" pathLength={1} d={TRACE} /><circle cx="52.92" cy="41.56" r="6.03" /><path className="rocket" d={ROCKET} /></svg>;
export const Waiting = ({ text }: { text: string }) => <div className="waiting" role="status"><Loader /><p>{text}</p></div>;

