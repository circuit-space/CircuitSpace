import type { Project, RuleSet } from '../types';

export type Role = 'owner' | 'editor' | 'viewer';
export const RANK: Record<Role, number> = { viewer: 1, editor: 2, owner: 3 };

export interface Me { id: string; name: string; email: string; google: boolean }

export interface Team {
  id: string; name: string; program: string; place: string; scheme: string;
  ownerId: string; uids: string[]; roles: Record<string, Role>; names: Record<string, string>;
}

export interface Design {
  id: string; name: string; ruleSet: RuleSet;
  ownerId: string; teamId: string | null; uids: string[]; roles: Record<string, Role>;
  public: boolean; credit: string;
  parts: number; problems: number; thumb: string;
  updatedAt: number; updatedBy: string;
  /** Unpacks the whole circuit, so only call it when it is needed */
  project: () => Project;
}

export interface Invite { code: string; kind: 'team' | 'design'; target: string; title: string; role: Exclude<Role, 'owner'>; byName: string; expiresAt: number }

export interface Person { id: string; name: string; mode: string; picked: string[] }
export interface Note { id: string; uid: string; name: string; text: string; part: string; done: boolean; at: number }

/** What the open project uses to reach its shared copy. */
export interface CloudLink {
  id: string;
  /** Something was edited here */
  changed: () => void;
  thumb: (picture: string) => void;
  flush: (keep?: boolean) => Promise<void>;
  close: () => void;
}

export const PROGRAMS = [
  { id: 'arc', label: 'American Rocketry Challenge' }, { id: 'sli', label: 'NASA Student Launch' }, { id: 'irec', label: 'Intercollegiate rocketry competition' },
  { id: 'nar', label: 'NAR section' }, { id: 'tripoli', label: 'Tripoli prefecture' }, { id: 'school', label: 'School or college club' }, { id: 'other', label: 'Other' },
];
export const ROLE_NAME: Record<Role, string> = { owner: 'Admin', editor: 'Editor', viewer: 'Viewer' };
export const ROLE_NOTE: Record<Role, string> = { owner: 'can edit designs and manage the team', editor: 'can create and edit designs', viewer: 'can view designs and leave notes' };
