import { addDoc, collection, deleteDoc, deleteField, doc, FieldPath, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import type { Project } from '../types';
import { useApp } from '../state/appStore';
import { useSession } from '../state/sessionStore';
import { db } from './firebase';
import { roleIn, useAccount } from './account';
import { design, explain, known, newDesignDoc } from './api';
import { diff, emptyPatch, extendOrder, flatten, fromContent, patchFlat, pathOf, projectFrom, valueOf, without, type Content, type Flat, type Order } from './patch';
import type { CloudLink, Design, Note, Person, Role } from './types';

const WAIT = 700, BEAT = 45000, GONE = 110000, PICTURE_EVERY = 60000;
const account = useAccount.setState, now = useAccount.getState;

/** Keeps the open project and its shared copy in step. */
class Live implements CloudLink {
  id: string;
  private base: Flat;
  private order: Order;
  private timer = 0;
  private sending = 0;
  private exists: boolean;
  private stops: (() => void)[] = [];
  private picture = '';
  private pictureAt = 0;
  private company: (() => void) | null = null;
  private notes: (() => void) | null = null;
  private closed = false;
  private role: Role | null = null;
  private teamId: string | null;

  constructor(id: string, base: Flat, order: Order, exists: boolean, teamId: string | null) { this.id = id; this.base = base; this.order = order; this.exists = exists; this.teamId = teamId; }

  changed() { useSession.setState({ saved: 'saving' }); window.clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.flush(), WAIT); }
  thumb(picture: string) {
    if (picture.length > 150000 || !this.exists) return;
    this.picture = picture;
    if (Date.now() - this.pictureAt > PICTURE_EVERY) void this.flush();
  }

  /**
   * Hands over what changed here. Firestore keeps it on the device until it can be sent, so this never waits for a signal.
   * `keep` also saves a new design that has not been changed yet.
   */
  async flush(keep = false) {
    window.clearTimeout(this.timer); this.timer = 0;
    const { project, report, readOnly } = useSession.getState();
    if (!project || project.id !== this.id || readOnly || this.closed) return;
    const mine = diff(this.base, flatten(project));
    // Looking at a template and leaving again should not fill the project list
    if (!this.exists) { if (keep || !emptyPatch(mine)) this.create(project); else useSession.setState({ saved: 'saved' }); return; }
    // The name can be empty while someone is still typing it
    if ('name' in mine.set && !String(mine.set.name).trim()) delete mine.set.name;
    const picture = this.picture && Date.now() - this.pictureAt > PICTURE_EVERY ? this.picture : '';
    if (emptyPatch(mine) && !picture) { if (!this.sending) useSession.setState({ saved: 'saved' }); return; }
    this.order = extendOrder(this.order, Object.keys(mine.set));
    const args: unknown[] = [];
    for (const [k, v] of Object.entries(mine.set)) args.push(new FieldPath(...pathOf(k)), valueOf(k, v, this.order));
    for (const k of mine.drop) args.push(new FieldPath(...pathOf(k)), deleteField());
    if (picture) { args.push('thumb', picture); this.picture = ''; this.pictureAt = Date.now(); }
    args.push('parts', project.sheets[0].components.length, 'problems', report?.analysis.errorCount ?? 0, 'updatedBy', now().me!.id, 'updatedAt', serverTimestamp());
    this.base = patchFlat(this.base, mine);
    this.track((updateDoc as (...a: unknown[]) => Promise<void>)(doc(db, 'designs', this.id), ...args));
  }

  private track(sent: Promise<void>) {
    this.sending++;
    useSession.setState({ saved: navigator.onLine ? 'saving' : 'offline' });
    sent.then(() => { if (!--this.sending && !this.closed && !this.timer) useSession.setState({ saved: 'saved' }); }, e => {
      this.sending--;
      if (this.closed) return;
      useSession.setState({ saved: 'failed' });
      useApp.getState().say(explain(e) ?? 'We could not save your last change.');
    });
  }

  private create(project: Project) {
    const made = newDesignDoc(project, this.teamId);
    this.exists = true; this.base = made.flat; this.order = made.order;
    const sent = setDoc(doc(db, 'designs', this.id), made.data);
    this.track(sent);
    account({ open: design(this.id, made.data) });
    // Watching a design the server has not received yet would be refused, as if someone had taken it away
    sent.then(() => { if (!this.closed) this.listen(); }, () => undefined);
    history.replaceState(null, '', `/d/${this.id}`);
  }

  listen(first?: { ok: () => void; no: (e: unknown) => void }) {
    this.stops.push(onSnapshot(doc(db, 'designs', this.id), { includeMetadataChanges: true }, s => {
      if (this.closed) return;
      const cached = s.metadata.fromCache;
      if (!s.exists()) { if (first) first.no(new Error('missing')); else if (!cached) this.lost(); return; }
      const d = s.data({ serverTimestamps: 'estimate' });
      const { flat, order } = fromContent(d.name, d.ruleSet, d.content as Content), shown = design(this.id, d);
      account({ open: shown });
      if (first) { this.base = flat; this.order = order; first.ok(); first = undefined; } else this.merge(flat, order);
      if (!s.metadata.hasPendingWrites && !this.timer && !this.sending) useSession.setState({ saved: 'saved' });
      this.keepCompany(shown);
    }, e => { if (this.closed) return; if (first) first.no(e); else this.lost(); }));
    // An admin can change what someone may do while they have the design open
    this.stops.push(useAccount.subscribe((s, p) => { if ((s.teams !== p.teams || s.me !== p.me || s.loaded !== p.loaded) && s.open?.id === this.id && !this.closed) this.keepCompany(s.open); }));
  }

  private merge(flat: Flat, order: Order) {
    const { project } = useSession.getState();
    if (!project || project.id !== this.id) return;
    const mine = diff(this.base, flatten(project)), theirs = without(diff(this.base, flat), mine);
    this.base = flat; this.order = { ...this.order, ...order };
    if (!emptyPatch(theirs)) useSession.getState().receive(theirs, this.order);
  }

  private lost() {
    this.closed = true;
    void import('../nav').then(n => n.leaveShut(this.id));
  }

  /** Watch for other people and notes, but only on designs that have more than one person. */
  private keepCompany(d: Design) {
    const role = roleIn(d), shared = !!role && (!!d.teamId || d.uids.length > 1), { me, loaded } = now(), builds = role === 'owner' || role === 'editor';
    if (this.role && role !== this.role && (loaded || !me)) {
      if (!role && !d.public) { this.lost(); return; }
      if (!builds && this.role !== 'viewer') useApp.getState().say('You now have view-only access to this design.');
      if (builds && this.role === 'viewer') useApp.getState().say('You can now edit this design.');
    }
    if (role || loaded || !me) this.role = role;
    if (!role && this.notes) { this.notes(); this.notes = null; account({ notes: [] }); }
    if (role && !this.notes) this.notes = onSnapshot(query(collection(db, 'designs', this.id, 'notes'), orderBy('at')), s => account({ notes: s.docs.map(n => { const x = n.data({ serverTimestamps: 'estimate' }); return { id: n.id, uid: x.uid, name: x.name, text: x.text, part: x.part, done: x.done, at: x.at instanceof Timestamp ? x.at.toMillis() : Date.now() } as Note; }) }), () => undefined);
    if (shared && !this.company) this.company = this.presence();
    if (!shared && this.company) { this.company(); this.company = null; }
    useSession.setState({ readOnly: !builds });
  }

  private presence() {
    const me = now().me!, at = doc(db, 'designs', this.id, 'presence', me.id);
    let last = '', timer = 0, seen: (Person & { at: number })[] = [];
    const tell = (force = false) => {
      window.clearTimeout(timer); timer = 0;
      const { mode, selection } = useApp.getState(), body = { name: me.name, mode, picked: selection.parts.slice(0, 20) }, text = JSON.stringify(body);
      if (document.hidden || (!force && (text === last || !now().here.length))) return;
      last = text;
      void setDoc(at, { ...body, at: serverTimestamp() }).catch(() => undefined);
    };
    const show = () => account({ here: seen.filter(p => p.id !== me.id && Date.now() - p.at < GONE).map(({ at: _, ...p }) => p) });
    const stop = [
      onSnapshot(collection(db, 'designs', this.id, 'presence'), s => {
        const before = now().here.length;
        seen = s.docs.map(x => { const v = x.data({ serverTimestamps: 'estimate' }); return { id: x.id, name: v.name, mode: v.mode, picked: v.picked ?? [], at: v.at instanceof Timestamp ? v.at.toMillis() : Date.now() }; });
        show();
        if (now().here.length > before) tell(true);
      }, () => undefined),
      useApp.subscribe((s, p) => { if ((s.selection !== p.selection || s.mode !== p.mode) && !timer) timer = window.setTimeout(() => tell(), 900); }),
    ];
    const beat = window.setInterval(() => { tell(true); show(); }, BEAT), leave = () => void deleteDoc(at).catch(() => undefined), back = () => { if (!document.hidden) tell(true); };
    window.addEventListener('pagehide', leave); document.addEventListener('visibilitychange', back);
    tell(true);
    return () => { stop.forEach(f => f()); window.clearInterval(beat); window.clearTimeout(timer); window.removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', back); leave(); account({ here: [] }); };
  }

  close() {
    this.closed = true;
    window.clearTimeout(this.timer);
    this.stops.forEach(f => f()); this.company?.(); this.notes?.();
    account({ open: null, here: [], notes: [] });
  }
  start(): Project { const { flat, order } = { flat: this.base, order: this.order }, p = projectFrom(this.id, flat, order, new Date().toISOString()); return p; }
}

/** Open a design by its address. Works signed out too, when its public link is on. */
export async function openShared(id: string): Promise<{ project: Project; link: CloudLink; readOnly: boolean }> {
  await known;
  const live = new Live(id, {}, {}, true, null);
  try { await new Promise<void>((ok, no) => live.listen({ ok, no })); } catch (e) { live.close(); throw e; }
  const role = roleIn(now().open!);
  return { project: live.start(), link: live, readOnly: role !== 'owner' && role !== 'editor' };
}

/** A new design that only reaches the account once it is changed. */
export const startDraft = (project: Project, teamId: string | null): CloudLink => new Live(project.id, flatten(project), {}, false, teamId);

const notesAt = () => collection(db, 'designs', now().open!.id, 'notes');
export const addNote = (text: string, part: string) => { const me = now().me!; return addDoc(notesAt(), { uid: me.id, name: me.name, text: text.trim().slice(0, 1000), part, done: false, at: serverTimestamp() }); };
export const setNoteDone = (id: string, done: boolean) => updateDoc(doc(notesAt(), id), { done });
export const removeNote = (id: string) => deleteDoc(doc(notesAt(), id));
