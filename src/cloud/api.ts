import {
  createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, GoogleAuthProvider, onAuthStateChanged, reauthenticateWithCredential, reauthenticateWithPopup,
  sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut as endSession, updateProfile, type User,
} from 'firebase/auth';
import {
  arrayUnion, clearIndexedDbPersistence, collection, deleteDoc, deleteField, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, terminate, Timestamp,
  updateDoc, waitForPendingWrites, where, writeBatch, type DocumentData,
} from 'firebase/firestore';
import type { Project } from '../types';
import { runChecks } from '../validation/rules';
import { deleteProject, listProjects } from '../projects/db';
import { useApp } from '../state/appStore';
import { auth, db } from './firebase';
import { remember, useAccount } from './account';
import { extendOrder, flatten, fromContent, projectFrom, toContent, type Content } from './patch';
import type { Design, Invite, Me, Role, Team } from './types';

export { openShared, startDraft, addNote, setNoteDone, removeNote } from './live';

const set = useAccount.setState, get = useAccount.getState;
const mustBeMe = (): Me => { const { me } = get(); if (!me) throw new Error('Please sign in first.'); return me; };

// ── Reading ──

const millis = (t: unknown) => (t instanceof Timestamp ? t.toMillis() : Date.now());
const team = (id: string, d: DocumentData): Team => ({ id, name: d.name, program: d.program, place: d.place, scheme: d.scheme, ownerId: d.ownerId, uids: d.uids, roles: d.roles, names: d.names });
export function design(id: string, d: DocumentData): Design {
  let made: Project | null = null;
  const updatedAt = millis(d.updatedAt);
  return {
    id, name: d.name, ruleSet: d.ruleSet, ownerId: d.ownerId, teamId: d.teamId ?? null, uids: d.uids, roles: d.roles, public: d.public, credit: d.credit,
    parts: d.parts, problems: d.problems, thumb: d.thumb, updatedAt, updatedBy: d.updatedBy,
    project: () => (made ??= (() => { const { flat, order } = fromContent(d.name, d.ruleSet, d.content as Content); return projectFrom(id, flat, order, new Date(updatedAt).toISOString()); })()),
  };
}

// ── Staying signed in ──

let ready: () => void;
/** Settles once we know who is here, and which teams they are in. */
export const known = new Promise<void>(r => { ready = r; });
let stops: (() => void)[] = [];
let teamStops = new Map<string, () => void>();
const found = new Map<string, Map<string, Design>>();
const publish = () => {
  const all = new Map<string, Design>();
  for (const group of found.values()) for (const [id, d] of group) { const had = all.get(id); if (!had || d.updatedAt >= had.updatedAt) all.set(id, d); }
  set({ designs: [...all.values()].sort((a, b) => b.updatedAt - a.updatedAt) });
};
const stopAll = () => { stops.forEach(f => f()); teamStops.forEach(f => f()); stops = []; teamStops = new Map(); found.clear(); };

function watchTeams(teams: Team[]) {
  const ids = new Set(teams.map(t => t.id));
  for (const [id, stop] of teamStops) if (!ids.has(id)) { stop(); teamStops.delete(id); found.delete(id); }
  for (const id of ids) if (!teamStops.has(id)) teamStops.set(id, onSnapshot(query(collection(db, 'designs'), where('teamId', '==', id)), s => { found.set(id, new Map(s.docs.map(d => [d.id, design(d.id, d.data({ serverTimestamps: 'estimate' }))]))); publish(); }, () => { found.delete(id); publish(); }));
  publish();
}

const meFrom = (u: User, name?: string): Me => ({ id: u.uid, name: name || u.displayName || 'New member', email: u.email ?? '', google: u.providerData.some(p => p.providerId === 'google.com') });
/** Set while an account is being made, because the name arrives a moment after the person does. */
let newName = '';

async function arrive(u: User) {
  stopAll();
  const me = meFrom(u, newName);
  set({ status: 'in', me, teams: [], designs: [], loaded: false });
  remember(true);
  let teamsIn = false, mineIn = false;
  const settle = () => { if (teamsIn && mineIn) set({ loaded: true }); };
  stops.push(onSnapshot(query(collection(db, 'teams'), where('uids', 'array-contains', u.uid)), s => {
    const teams = s.docs.map(d => team(d.id, d.data())).sort((a, b) => a.name.localeCompare(b.name));
    teamsIn = true; set({ teams }); watchTeams(teams); settle(); ready();
  }, () => { teamsIn = true; settle(); ready(); }));
  stops.push(onSnapshot(query(collection(db, 'designs'), where('uids', 'array-contains', u.uid)), s => {
    found.set('mine', new Map(s.docs.map(d => [d.id, design(d.id, d.data({ serverTimestamps: 'estimate' }))]))); mineIn = true; publish(); settle();
  }, () => { mineIn = true; settle(); }));
  try {
    const at = doc(db, 'users', u.uid), saved = await getDoc(at), app = useApp.getState();
    if (get().me?.id !== u.uid) return;
    if (saved.exists()) { const d = saved.data(); set({ me: { ...me, name: newName || d.name } }); if (d.look || d.scheme) app.paint({ look: d.look, scheme: d.scheme }); }
    else await setDoc(at, { name: me.name, look: app.look, scheme: app.scheme, createdAt: serverTimestamp() });
  } catch { /* offline: the name from the sign-in will do */ }
}

export function start() {
  set({ status: 'starting' });
  onAuthStateChanged(auth, u => {
    if (u) { void arrive(u); return; }
    stopAll(); remember(false);
    set({ status: 'out', me: null, teams: [], designs: [], loaded: false });
    ready();
  });
}

const WORDS: Record<string, string> = {
  'auth/invalid-credential': 'The email or password is incorrect.', 'auth/user-not-found': 'We could not find an account with that email.', 'auth/wrong-password': 'The password is incorrect.',
  'auth/email-already-in-use': 'An account with that email already exists. Try signing in instead.', 'auth/weak-password': 'Your password must be at least 6 characters long.', 'auth/invalid-email': 'Please enter a valid email address.',
  'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Allow pop-ups for this site and try again.', 'auth/network-request-failed': 'You appear to be offline. Check your connection and try again.', 'auth/too-many-requests': 'There have been too many attempts. Wait a few minutes or reset your password.',
  'auth/requires-recent-login': 'For your security, please sign out and sign in again before you delete your account.', 'permission-denied': 'You do not have permission to do that.', unavailable: 'You appear to be offline. Check your connection and try again.', 'resource-exhausted': 'CircuitSpace is over its storage limit for today. Your work is safe on this device and will sync tomorrow.',
};
/** Null when the person simply closed the window. */
export function explain(e: unknown): string | null {
  const code = (e as { code?: string })?.code ?? '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled') return null;
  return WORDS[code] ?? (code ? `Something went wrong (${code}). Please try again.` : e instanceof Error ? e.message : 'Something went wrong. Please try again.');
}

const google = () => { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return p; };
export const signInGoogle = async () => { await signInWithPopup(auth, google()); };
export const signInEmail = async (email: string, password: string) => { await signInWithEmailAndPassword(auth, email.trim(), password); };
export async function signUp(name: string, email: string, password: string) {
  newName = name.trim();
  try { const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password); await updateProfile(user, { displayName: newName }); } finally { newName = ''; }
}
export const resetPassword = (email: string) => sendPasswordResetEmail(auth, email.trim());

/** Leaves nothing behind, because plenty of teams share a school computer. */
export async function signOut() {
  await Promise.race([waitForPendingWrites(db), new Promise(r => setTimeout(r, 4000))]);
  stopAll();
  await endSession(auth); remember(false);
  await terminate(db).catch(() => undefined); await clearIndexedDbPersistence(db).catch(() => undefined);
  location.assign('/');
}

export async function rename(name: string) {
  const me = mustBeMe(), clean = name.trim().slice(0, 60);
  if (!clean || clean === me.name) return;
  await updateProfile(auth.currentUser!, { displayName: clean });
  const b = writeBatch(db);
  b.update(doc(db, 'users', me.id), { name: clean });
  for (const t of get().teams) b.update(doc(db, 'teams', t.id), { [`names.${me.id}`]: clean });
  for (const d of get().designs) if (d.ownerId !== me.id && d.uids.includes(me.id)) b.set(doc(db, 'designs', d.id, 'people', me.id), { name: clean });
  await b.commit();
  set({ me: { ...me, name: clean } });
}
export const keepLook = (look: string, scheme: string) => { const { me } = get(); if (me) void updateDoc(doc(db, 'users', me.id), { look, scheme }).catch(() => undefined); };

export async function deleteAccount(password: string) {
  const me = mustBeMe(), user = auth.currentUser!, held = get().teams.filter(t => t.ownerId === me.id && t.uids.length > 1);
  if (held.length) throw new Error(`You own ${held.map(t => t.name).join(' and ')}. Transfer ownership to a teammate or delete the team before you delete your account.`);
  if (me.google) await reauthenticateWithPopup(user, google()); else await reauthenticateWithCredential(user, EmailAuthProvider.credential(me.email, password));
  for (const d of get().designs) { if (d.ownerId === me.id) await removeDesign(d.id); else if (d.uids.includes(me.id)) await leaveDesign(d.id); }
  for (const t of get().teams) { if (t.ownerId === me.id) await deleteDoc(doc(db, 'teams', t.id)); else await leaveTeam(t.id); }
  for (const i of await myInvites()) await deleteDoc(doc(db, 'invites', i.code));
  await deleteDoc(doc(db, 'users', me.id));
  stopAll(); remember(false);
  await deleteUser(user);
  await terminate(db).catch(() => undefined); await clearIndexedDbPersistence(db).catch(() => undefined);
  location.assign('/');
}

// ── Designs ──

export function newDesignDoc(p: Project, teamId: string | null) {
  const me = mustBeMe(), flat = flatten(p), order = extendOrder({}, Object.keys(flat)), report = runChecks(p);
  return {
    order, flat,
    data: {
      name: (p.name.trim() || 'Untitled design').slice(0, 80), ruleSet: p.ruleSet, content: toContent(flat, order), thumb: p.thumb && p.thumb.length < 150000 ? p.thumb : '', parts: p.sheets[0].components.length, problems: report.analysis.errorCount,
      ownerId: me.id, teamId, uids: [me.id], roles: { [me.id]: 'owner' }, public: false, credit: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: me.id,
    },
  };
}
export const createDesign = (p: Project, teamId: string | null = null) => setDoc(doc(db, 'designs', p.id), newDesignDoc(p, teamId).data);

const drain = async (path: string) => { const s = await getDocs(collection(db, path)).catch(() => null); if (s?.size) { const b = writeBatch(db); s.docs.forEach(d => b.delete(d.ref)); await b.commit().catch(() => undefined); } };
export async function removeDesign(id: string) {
  await Promise.all([drain(`designs/${id}/notes`), drain(`designs/${id}/people`), drain(`designs/${id}/presence`)]);
  await deleteDoc(doc(db, 'designs', id));
}
/** Only the name is sent, so nobody's edits to the circuit are touched. */
export const renameDesign = (id: string, name: string) => updateDoc(doc(db, 'designs', id), { name: name.trim().slice(0, 80) || 'Untitled design', updatedAt: serverTimestamp(), updatedBy: mustBeMe().id });
export const setPublic = (id: string, on: boolean) => updateDoc(doc(db, 'designs', id), { public: on });
export const setCredit = (id: string, credit: string) => updateDoc(doc(db, 'designs', id), { credit: credit.slice(0, 80) });
export const moveDesign = (id: string, teamId: string | null) => updateDoc(doc(db, 'designs', id), { teamId });

export async function peopleOf(d: Design): Promise<Record<string, string>> {
  const s = await getDocs(collection(db, 'designs', d.id, 'people')).catch(() => null);
  return Object.fromEntries((s?.docs ?? []).map(x => [x.id, String(x.data().name)]));
}
export const setPersonRole = (d: Design, uid: string, role: Role) => updateDoc(doc(db, 'designs', d.id), { [`roles.${uid}`]: role });
export async function removePerson(d: Design, uid: string) {
  await updateDoc(doc(db, 'designs', d.id), { uids: d.uids.filter(u => u !== uid), [`roles.${uid}`]: deleteField() });
  await deleteDoc(doc(db, 'designs', d.id, 'people', uid)).catch(() => undefined);
}
export async function leaveDesign(id: string) {
  const me = mustBeMe(), d = get().designs.find(x => x.id === id);
  if (!d) return;
  await deleteDoc(doc(db, 'designs', id, 'people', me.id)).catch(() => undefined);
  await updateDoc(doc(db, 'designs', id), { uids: d.uids.filter(u => u !== me.id), [`roles.${me.id}`]: deleteField() });
}

/** Move what was made before signing in. A local copy only goes once the account has it. */
export async function bringLocal(): Promise<number> {
  const local = await listProjects();
  let n = 0;
  for (const p of local) { await createDesign(p); await deleteProject(p.id); n++; }
  return n;
}

// ── Teams ──

export async function createTeam(t: Pick<Team, 'name' | 'program' | 'place' | 'scheme'>): Promise<string> {
  const me = mustBeMe(), at = doc(collection(db, 'teams'));
  await setDoc(at, { ...t, ownerId: me.id, uids: [me.id], roles: { [me.id]: 'owner' }, names: { [me.id]: me.name }, createdAt: serverTimestamp() });
  return at.id;
}
export const updateTeam = (id: string, patch: Partial<Pick<Team, 'name' | 'program' | 'place' | 'scheme'>>) => updateDoc(doc(db, 'teams', id), patch);
export const setMemberRole = (id: string, uid: string, role: Role) => updateDoc(doc(db, 'teams', id), { [`roles.${uid}`]: role });
export const handOver = (id: string, uid: string) => updateDoc(doc(db, 'teams', id), { ownerId: uid, [`roles.${uid}`]: 'owner' });
export const removeMember = (t: Team, uid: string) => updateDoc(doc(db, 'teams', t.id), { uids: t.uids.filter(u => u !== uid), [`roles.${uid}`]: deleteField(), [`names.${uid}`]: deleteField() });
export async function leaveTeam(id: string) { const me = mustBeMe(), t = get().teams.find(x => x.id === id); if (t) await removeMember(t, me.id); }
/** Designs go back to whoever made them. */
export async function deleteTeam(id: string) {
  const b = writeBatch(db);
  for (const d of get().designs) if (d.teamId === id) b.update(doc(db, 'designs', d.id), { teamId: null });
  await b.commit();
  await deleteDoc(doc(db, 'teams', id));
}

// ── Invites ──

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(18)), b => LETTERS[b % LETTERS.length]).join('');
const invite = (code: string, d: DocumentData): Invite => ({ code, kind: d.kind, target: d.target, title: d.title, role: d.role, byName: d.byName, expiresAt: millis(d.expiresAt) });
async function myInvites(): Promise<Invite[]> { const s = await getDocs(query(collection(db, 'invites'), where('by', '==', mustBeMe().id))); return s.docs.map(d => invite(d.id, d.data())); }

/** One working link for each role, made again when the last one has run out. */
export async function inviteFor(kind: Invite['kind'], target: string, title: string, role: Invite['role']): Promise<Invite> {
  const me = mustBeMe(), has = (await myInvites()).find(i => i.kind === kind && i.target === target && i.role === role && i.expiresAt > Date.now() + 3 * 86400000);
  if (has) return has;
  const code = newCode(), expiresAt = Date.now() + 30 * 86400000;
  await setDoc(doc(db, 'invites', code), { kind, target, title: title.slice(0, 80), role, by: me.id, byName: me.name, expiresAt: Timestamp.fromMillis(expiresAt) });
  return { code, kind, target, title, role, byName: me.name, expiresAt };
}
export async function stopInvites(kind: Invite['kind'], target: string) { for (const i of await myInvites()) if (i.kind === kind && i.target === target) await deleteDoc(doc(db, 'invites', i.code)); }
export async function readInvite(code: string): Promise<Invite | null> { const s = await getDoc(doc(db, 'invites', code)); return s.exists() ? invite(code, s.data()) : null; }
export async function acceptInvite(i: Invite) {
  const me = mustBeMe(), kind = i.kind === 'team' ? 'teams' : 'designs', at = doc(db, kind, i.target), b = writeBatch(db);
  if (i.kind === 'team' ? get().teams.some(t => t.id === i.target) : get().designs.some(d => d.id === i.target && d.uids.includes(me.id))) return;
  b.set(doc(at, 'joins', me.id), { code: i.code });
  b.update(at, { uids: arrayUnion(me.id), [`roles.${me.id}`]: i.role, ...(i.kind === 'team' && { [`names.${me.id}`]: me.name }) });
  if (i.kind === 'design') b.set(doc(at, 'people', me.id), { name: me.name });
  await b.commit();
}
