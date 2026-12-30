import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { arrayUnion, collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch, type Firestore } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;
const as = (uid: string | null) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore() as unknown as Firestore;
const DAY = 86400000, CODE = 'abcdefghjkmnpqrs', soon = () => Timestamp.fromMillis(Date.now() + 7 * DAY);
const design = (uid: string, more = {}) => ({ name: 'Eagle', ruleSet: 'arc2027', content: { v: 2 }, thumb: '', parts: 0, problems: 0, ownerId: uid, teamId: null, uids: [uid], roles: { [uid]: 'owner' }, public: false, credit: '', createdAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: uid, ...more });
const team = (uid: string, more = {}) => ({ name: 'Rockets', program: 'arc', place: '', scheme: 'green', ownerId: uid, uids: [uid], roles: { [uid]: 'owner' }, names: { [uid]: 'Ana' }, createdAt: serverTimestamp(), ...more });
const plant = (f: (db: Firestore) => Promise<unknown>) => env.withSecurityRulesDisabled(async c => { await f(c.firestore() as unknown as Firestore); });
const edit = (db: Firestore, uid: string, patch = {}) => updateDoc(doc(db, 'designs/d'), { name: 'Eagle 2', updatedAt: serverTimestamp(), updatedBy: uid, ...patch });
const joins = (db: Firestore, kind: 'teams' | 'designs', id: string, uid: string, role: string, code = CODE, extra = {}) => {
  const b = writeBatch(db);
  b.set(doc(db, `${kind}/${id}/joins/${uid}`), { code });
  b.update(doc(db, `${kind}/${id}`), { uids: arrayUnion(uid), [`roles.${uid}`]: role, ...(kind === 'teams' && { [`names.${uid}`]: 'Ben' }), ...extra });
  return b.commit();
};

beforeAll(async () => { env = await initializeTestEnvironment({ projectId: 'circuitspace', firestore: { rules: readFileSync('firestore.rules', 'utf8') } }); });
beforeEach(async () => {
  await env.clearFirestore();
  await plant(async db => {
    await setDoc(doc(db, 'teams/t'), team('cap', { uids: ['cap', 'bld', 'vwr'], roles: { cap: 'owner', bld: 'editor', vwr: 'viewer' }, names: { cap: 'C', bld: 'B', vwr: 'V' } }));
    await setDoc(doc(db, 'designs/d'), design('own'));
    await setDoc(doc(db, 'designs/td'), design('bld', { teamId: 't' }));
    await setDoc(doc(db, `invites/${CODE}`), { kind: 'team', target: 't', title: 'Rockets', role: 'viewer', by: 'cap', byName: 'C', expiresAt: soon() });
    await setDoc(doc(db, 'invites/designinvite00001'), { kind: 'design', target: 'd', title: 'Eagle', role: 'editor', by: 'own', byName: 'O', expiresAt: soon() });
    await setDoc(doc(db, 'invites/expiredinvite0001'), { kind: 'team', target: 't', title: 'Rockets', role: 'editor', by: 'cap', byName: 'C', expiresAt: Timestamp.fromMillis(Date.now() - DAY) });
  });
});
afterAll(async () => { await env.cleanup(); });

describe('designs', () => {
  it('are private until shared', async () => {
    await assertSucceeds(getDoc(doc(as('own'), 'designs/d')));
    await assertFails(getDoc(doc(as('eve'), 'designs/d')));
    await assertFails(getDoc(doc(as(null), 'designs/d')));
    await assertFails(edit(as('eve'), 'eve'));
    await assertFails(getDocs(collection(as('eve'), 'designs')));
  });
  it('open to anyone with a public link, to look only', async () => {
    await assertSucceeds(updateDoc(doc(as('own'), 'designs/d'), { public: true, credit: 'Eagle Rocketry' }));
    await assertSucceeds(getDoc(doc(as(null), 'designs/d')));
    await assertFails(edit(as('eve'), 'eve'));
    await assertFails(getDocs(query(collection(as(null), 'designs'), where('public', '==', true))));
    await assertFails(getDocs(collection(as('eve'), 'designs/d/notes')));
    await assertFails(getDocs(collection(as(null), 'designs/d/people')));
    await assertSucceeds(updateDoc(doc(as('own'), 'designs/d'), { public: false }));
    await assertFails(getDoc(doc(as(null), 'designs/d')));
  });
  it('can only be created in your own name', async () => {
    await assertSucceeds(setDoc(doc(as('ana'), 'designs/n1'), design('ana')));
    await assertFails(setDoc(doc(as('ana'), 'designs/n2'), design('own')));
    await assertFails(setDoc(doc(as('ana'), 'designs/n3'), design('ana', { uids: ['ana', 'own'], roles: { ana: 'owner', own: 'viewer' } })));
    await assertFails(setDoc(doc(as('ana'), 'designs/n4'), design('ana', { teamId: 't' })));
    await assertFails(setDoc(doc(as('vwr'), 'designs/n5'), design('vwr', { teamId: 't' })));
    await assertSucceeds(setDoc(doc(as('bld'), 'designs/n6'), design('bld', { teamId: 't' })));
    await assertFails(setDoc(doc(as('ana'), 'designs/n7'), design('ana', { extra: 1 })));
    await assertFails(setDoc(doc(as('ana'), 'designs/n8'), design('ana', { thumb: 'x'.repeat(150001) })));
  });
  it('in a team follow team roles', async () => {
    const save = (uid: string) => updateDoc(doc(as(uid), 'designs/td'), { name: 'New', updatedAt: serverTimestamp(), updatedBy: uid });
    for (const u of ['cap', 'bld', 'vwr']) await assertSucceeds(getDoc(doc(as(u), 'designs/td')));
    await assertSucceeds(save('cap')); await assertSucceeds(save('bld')); await assertFails(save('vwr'));
    await assertFails(updateDoc(doc(as('vwr'), 'designs/td'), { public: true }));
    await assertSucceeds(updateDoc(doc(as('cap'), 'designs/td'), { public: true }));
    await assertFails(deleteDoc(doc(as('vwr'), 'designs/td')));
    await assertSucceeds(deleteDoc(doc(as('cap'), 'designs/td')));
  });
  it('can be listed by the person or the team they belong to', async () => {
    await assertSucceeds(getDocs(query(collection(as('own'), 'designs'), where('uids', 'array-contains', 'own'))));
    await assertSucceeds(getDocs(query(collection(as('vwr'), 'designs'), where('teamId', '==', 't'))));
    await assertFails(getDocs(query(collection(as('eve'), 'designs'), where('teamId', '==', 't'))));
    await assertFails(getDocs(query(collection(as('eve'), 'designs'), where('uids', 'array-contains', 'own'))));
  });
  it('cannot have their history or ownership faked', async () => {
    await assertFails(edit(as('own'), 'someone'));
    await assertFails(updateDoc(doc(as('own'), 'designs/d'), { createdAt: Timestamp.now() }));
    await assertFails(updateDoc(doc(as('own'), 'designs/d'), { ownerId: 'eve' }));
    await assertFails(updateDoc(doc(as('own'), 'designs/d'), { uids: ['own', 'eve'], 'roles.eve': 'editor' }));
    await assertFails(updateDoc(doc(as('bld'), 'designs/td'), { teamId: 'nowhere' }));
  });
});

describe('invites', () => {
  it('let the holder join with the role given and nothing more', async () => {
    await assertFails(joins(as('ben'), 'teams', 't', 'ben', 'editor'));
    await assertFails(joins(as('ben'), 'teams', 't', 'ben', 'owner'));
    await assertFails(joins(as('ben'), 'teams', 't', 'ben', 'viewer', CODE, { name: 'Taken' }));
    await assertFails(joins(as('ben'), 'teams', 't', 'eve', 'viewer'));
    await assertSucceeds(joins(as('ben'), 'teams', 't', 'ben', 'viewer'));
    await assertSucceeds(getDoc(doc(as('ben'), 'designs/td')));
  });
  it('need to be live and meant for that team or design', async () => {
    await assertFails(joins(as('ben'), 'teams', 't', 'ben', 'editor', 'expiredinvite0001'));
    await assertFails(joins(as('ben'), 'teams', 't', 'ben', 'editor', 'designinvite00001'));
    await assertFails(joins(as('ben'), 'teams', 't', 'ben', 'editor', 'madeupinvite00001'));
    await assertFails(updateDoc(doc(as('ben'), 'teams/t'), { uids: arrayUnion('ben'), 'roles.ben': 'viewer', 'names.ben': 'Ben' }));
    await assertSucceeds(joins(as('ben'), 'designs', 'd', 'ben', 'editor', 'designinvite00001'));
    await assertSucceeds(edit(as('ben'), 'ben'));
    await assertSucceeds(setDoc(doc(as('ben'), 'designs/d/people/ben'), { name: 'Ben' }));
    await assertFails(updateDoc(doc(as('ben'), 'designs/d'), { public: true }));
  });
  it('can only be made by whoever runs the team or design', async () => {
    const make = (uid: string, more = {}, code = 'freshinvite000001') => setDoc(doc(as(uid), `invites/${code}`), { kind: 'team', target: 't', title: 'Rockets', role: 'editor', by: uid, byName: 'X', expiresAt: soon(), ...more });
    await assertSucceeds(make('cap'));
    for (const u of ['bld', 'vwr', 'eve']) await assertFails(make(u, {}, `freshinvite0000${u}`));
    await assertFails(make('cap', { role: 'owner' }, 'freshinvite000003'));
    await assertFails(make('cap', { expiresAt: Timestamp.fromMillis(Date.now() + 90 * DAY) }, 'freshinvite000004'));
    await assertFails(make('cap', {}, 'short'));
    await assertSucceeds(make('own', { kind: 'design', target: 'd' }, 'freshinvite000005'));
    await assertFails(make('eve', { kind: 'design', target: 'd' }, 'freshinvite000006'));
  });
  it('cannot be found without the code', async () => {
    await assertSucceeds(getDoc(doc(as(null), `invites/${CODE}`)));
    await assertFails(getDocs(collection(as('eve'), 'invites')));
    await assertFails(getDocs(query(collection(as('eve'), 'invites'), where('target', '==', 't'))));
    await assertSucceeds(getDocs(query(collection(as('cap'), 'invites'), where('by', '==', 'cap'))));
    await assertFails(getDoc(doc(as('vwr'), 'teams/t/joins/ben')));
    await assertFails(deleteDoc(doc(as('eve'), `invites/${CODE}`)));
    await assertSucceeds(deleteDoc(doc(as('cap'), `invites/${CODE}`)));
  });
});

describe('teams', () => {
  it('are visible to members only', async () => {
    await assertSucceeds(getDoc(doc(as('vwr'), 'teams/t')));
    await assertFails(getDoc(doc(as('eve'), 'teams/t')));
    await assertSucceeds(getDocs(query(collection(as('vwr'), 'teams'), where('uids', 'array-contains', 'vwr'))));
    await assertFails(getDocs(collection(as('eve'), 'teams')));
    await assertSucceeds(setDoc(doc(as('ana'), 'teams/n'), team('ana')));
    await assertFails(setDoc(doc(as('ana'), 'teams/n2'), team('ana', { uids: ['ana', 'eve'], roles: { ana: 'owner', eve: 'editor' }, names: { ana: 'A', eve: 'E' } })));
  });
  it('are run by captains', async () => {
    const t = (u: string) => doc(as(u), 'teams/t');
    await assertSucceeds(updateDoc(t('cap'), { name: 'Falcons', 'roles.vwr': 'editor' }));
    await assertFails(updateDoc(t('bld'), { name: 'Mine' }));
    await assertFails(updateDoc(t('bld'), { 'roles.bld': 'owner' }));
    await assertFails(updateDoc(t('cap'), { uids: arrayUnion('eve'), 'roles.eve': 'editor', 'names.eve': 'E' }));
    await assertSucceeds(updateDoc(t('cap'), { uids: ['cap', 'bld'], 'roles.vwr': deleteField(), 'names.vwr': deleteField() }));
    await assertFails(getDoc(doc(as('vwr'), 'designs/td')));
    await assertFails(deleteDoc(t('bld')));
  });
  it('let members leave and rename themselves', async () => {
    const t = (u: string) => doc(as(u), 'teams/t');
    await assertSucceeds(updateDoc(t('bld'), { 'names.bld': 'Bea' }));
    await assertFails(updateDoc(t('bld'), { 'names.cap': 'Hacked' }));
    await assertSucceeds(updateDoc(t('bld'), { uids: ['cap', 'vwr'], 'roles.bld': deleteField(), 'names.bld': deleteField() }));
    await assertFails(updateDoc(t('cap'), { uids: ['vwr'], 'roles.cap': deleteField(), 'names.cap': deleteField() }));
  });
});

describe('presence, notes and settings', () => {
  it('stay inside the design', async () => {
    const here = (u: string, as_ = u) => setDoc(doc(as(u), `designs/td/presence/${as_}`), { name: 'X', mode: 'bench', picked: [], at: serverTimestamp() });
    await assertSucceeds(here('vwr')); await assertFails(here('eve')); await assertFails(here('vwr', 'cap'));
    const note = (u: string, id: string, more = {}) => setDoc(doc(as(u), `designs/td/notes/${id}`), { uid: u, name: 'X', text: 'Check U2', part: '', done: false, at: serverTimestamp(), ...more });
    await assertSucceeds(note('vwr', 'n1')); await assertFails(note('eve', 'n2')); await assertFails(note('vwr', 'n3', { uid: 'cap' }));
    await assertSucceeds(updateDoc(doc(as('bld'), 'designs/td/notes/n1'), { done: true }));
    await assertFails(updateDoc(doc(as('bld'), 'designs/td/notes/n1'), { text: 'Changed' }));
    await assertSucceeds(note('cap', 'n4')); await assertFails(deleteDoc(doc(as('vwr'), 'designs/td/notes/n4')));
    await assertSucceeds(deleteDoc(doc(as('vwr'), 'designs/td/notes/n1')));
  });
  it('keep personal settings personal', async () => {
    await assertSucceeds(setDoc(doc(as('ana'), 'users/ana'), { name: 'Ana', look: 'dark', scheme: 'blue', createdAt: serverTimestamp() }));
    await assertFails(getDoc(doc(as('eve'), 'users/ana')));
    await assertFails(setDoc(doc(as('eve'), 'users/ana'), { name: 'Eve' }));
    await assertFails(setDoc(doc(as('ana'), 'users/ana'), { name: 'Ana', admin: true }));
  });
});
