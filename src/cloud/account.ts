import { create } from 'zustand';
import type { Design, Me, Note, Person, Role, Team } from './types';
import { RANK } from './types';

interface Account {
  /** `off` until Firebase has been needed at all, so visitors never download it */
  status: 'off' | 'starting' | 'out' | 'in';
  me: Me | null;
  teams: Team[];
  designs: Design[];
  loaded: boolean;
  /** The shared design that is open, as last heard from the server */
  open: Design | null;
  here: Person[];
  notes: Note[];
}

export const useAccount = create<Account>(() => ({ status: 'off', me: null, teams: [], designs: [], loaded: false, open: null, here: [], notes: [] }));

/** Firebase loads the first time something needs it. */
let api: Promise<typeof import('./api')> | null = null;
export const cloud = () => (api ??= import('./api').then(m => { m.start(); return m; }).catch(e => { api = null; throw e; }));

const HINT = 'cs-account';
export const remember = (on: boolean) => { try { if (on) localStorage.setItem(HINT, '1'); else localStorage.removeItem(HINT); } catch { /* private mode */ } };
export const wasSignedIn = () => { try { return localStorage.getItem(HINT) === '1'; } catch { return false; } };

export const teamOf = (id: string | null | undefined) => (id ? useAccount.getState().teams.find(t => t.id === id) : undefined);

/** The most a person may do, from the design itself or through their team. */
export function roleIn(d: Pick<Design, 'roles' | 'teamId'>, me = useAccount.getState().me, teams = useAccount.getState().teams): Role | null {
  if (!me) return null;
  const own = d.roles[me.id], through = d.teamId ? teams.find(t => t.id === d.teamId)?.roles[me.id] : undefined;
  if (own && through) return RANK[own] >= RANK[through] ? own : through;
  return own ?? through ?? null;
}

export const nameOf = (id: string, d?: Pick<Design, 'teamId'> | null) => {
  const { me, teams, here } = useAccount.getState();
  if (me?.id === id) return 'you';
  return (d?.teamId ? teams.find(t => t.id === d.teamId)?.names[id] : undefined) ?? here.find(p => p.id === id)?.name ?? teams.find(t => t.names[id])?.names[id] ?? null;
};

/** Teammates get different colors, in the order they joined. */
const INKS = ['#d6336c', '#1c7ed6', '#e8590c', '#7048e8', '#0c8599', '#2f9e44', '#ae3ec9', '#c2255c'];
export const inkOf = (id: string) => {
  const { teams, open } = useAccount.getState(), at = (teams.find(t => t.uids.includes(id)) ?? open)?.uids.indexOf(id) ?? -1;
  if (at >= 0) return INKS[at % INKS.length];
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return INKS[h % INKS.length];
};
export const initials = (name: string) => name.trim().split(/\s+/).map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';
