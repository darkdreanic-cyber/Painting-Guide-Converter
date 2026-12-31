import { useCallback, useEffect, useState } from 'react';
import type { Project } from '../utils/projects';

const DB_NAME = 'brushwork_codex_projects_v1';
const STORE = 'projects';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('This browser would not open its storage. Close other tabs of the app and reload the page.'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('This browser could not save that. Reload the page and try again.'));
    });
  } finally {
    db.close();
  }
}

export interface Projects {
  projects: Array<Project>;
  /** False until the stored projects have been read. */
  loaded: boolean;
  /** Stores a new project, or a changed one. */
  save: (project: Project) => void;
  remove: (id: string) => void;
}

/** The painter's projects, kept in this browser. Where storage is refused they last for the visit. */
export function useProjects(): Projects {
  const [projects, setProjects] = useState<Array<Project>>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void withStore<Array<Project>>('readonly', (store) => store.getAll() as IDBRequest<Array<Project>>)
      .catch(() => [])
      .then((stored) => {
        if (cancelled) {return;}
        setProjects(stored.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const save = useCallback((project: Project) => {
    setProjects((was) => [project, ...was.filter((each) => each.id !== project.id)]);
    void withStore('readwrite', (store) => store.put(project)).catch(() => undefined);
  }, []);
  const remove = useCallback((id: string) => {
    setProjects((was) => was.filter((each) => each.id !== id));
    void withStore('readwrite', (store) => store.delete(id)).catch(() => undefined);
  }, []);

  return { projects, loaded, save, remove };
}
