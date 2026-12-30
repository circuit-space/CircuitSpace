import type { DBSchema, IDBPDatabase } from 'idb';
import { openDB } from 'idb';
import type { Project } from '../types';
import { migrateProject } from './migrate';

interface CircuitSpaceDB extends DBSchema {
  projects: { key: string; value: Project; indexes: { modifiedAt: string } };
}

/** Projects made before accounts existed. They are only read here, so they can be moved into an account. */
let dbPromise: Promise<IDBPDatabase<CircuitSpaceDB>> | null = null;

function getDB() {
  dbPromise ??= openDB<CircuitSpaceDB>('CircuitSpaceDB', 1, {
    upgrade(db) {
      const store = db.createObjectStore('projects', { keyPath: 'id' });
      store.createIndex('modifiedAt', 'modifiedAt');
    },
  });
  return dbPromise;
}

export async function deleteProject(id: string): Promise<void> {
  await (await getDB()).delete('projects', id);
}

/** Newest first. A project that cannot be read is skipped, never deleted. */
export async function listProjects(): Promise<Project[]> {
  const rows = await (await getDB()).getAllFromIndex('projects', 'modifiedAt');
  return rows.reverse().flatMap(p => {
    try { return [migrateProject(p)]; } catch { return []; }
  });
}
