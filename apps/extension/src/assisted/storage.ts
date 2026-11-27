import {
  AssistedError,
  ASSISTED_LIMITS,
  validateStored,
  type AssistedRepository,
  type StoredAssisted,
} from './model';

export const ASSISTED_DATABASE = 'gateway.assisted.v1';
export class IndexedDbAssisted implements AssistedRepository {
  private database: Promise<IDBDatabase> | undefined;
  private open() {
    if (!this.database)
      this.database = new Promise<IDBDatabase>((resolve, reject) => {
        let abandoned = false;
        const opening = indexedDB.open(ASSISTED_DATABASE, 1);
        opening.onupgradeneeded = () =>
          opening.result.createObjectStore('sessions', {
            keyPath: 'record.sessionId',
          });
        opening.onerror = opening.onblocked = () => {
          abandoned = true;
          this.database = undefined;
          reject(new AssistedError('STORAGE_UNAVAILABLE'));
        };
        opening.onsuccess = () => {
          const db = opening.result;
          if (abandoned) {
            db.close();
            return;
          }
          db.onversionchange = () => {
            db.close();
            this.database = undefined;
          };
          resolve(db);
        };
      }).catch(() => {
        this.database = undefined;
        throw new AssistedError('STORAGE_UNAVAILABLE');
      });
    return this.database;
  }
  async mutate<T>(change: (sessions: StoredAssisted[]) => T): Promise<T> {
    let tx: IDBTransaction;
    try {
      tx = (await this.open()).transaction('sessions', 'readwrite');
    } catch {
      throw new AssistedError('STORAGE_UNAVAILABLE');
    }
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () =>
        reject(new AssistedError('STORAGE_UNAVAILABLE'));
    });
    void done.catch(() => {});
    try {
      const store = tx.objectStore('sessions');
      const raw: StoredAssisted[] = await new Promise((resolve, reject) => {
        const request = store.getAll(undefined, ASSISTED_LIMITS.sessions + 1);
        request.onsuccess = () => resolve(request.result as StoredAssisted[]);
        request.onerror = () =>
          reject(new AssistedError('STORAGE_UNAVAILABLE'));
      });
      if (raw.length > ASSISTED_LIMITS.sessions)
        throw new AssistedError('STORAGE_UNAVAILABLE');
      const sessions = raw.map(validateStored);
      const versions = new Map(
        sessions.map(({ record }) => [record.sessionId, record.revision]),
      );
      // Synchronous callback only: decode/hash/filesystem/network awaits stay outside IDB transactions.
      const result = change(sessions);
      if (result instanceof Promise) throw new AssistedError('INVALID_REQUEST');
      if (
        sessions.length > ASSISTED_LIMITS.sessions ||
        sessions.reduce(
          (sum, session) =>
            sum +
            session.files.reduce((count, file) => count + file.bytes.size, 0),
          0,
        ) > ASSISTED_LIMITS.storedBytes
      )
        throw new AssistedError('LIMIT_EXCEEDED');
      const retained = new Set(sessions.map(({ record }) => record.sessionId));
      for (const id of versions.keys()) if (!retained.has(id)) store.delete(id);
      for (const session of sessions) {
        validateStored(session);
        if (versions.get(session.record.sessionId) !== session.record.revision)
          store.put(session);
      }
      await done;
      return result;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* Already closed. */
      }
      await done.catch(() => {});
      if (error instanceof AssistedError) throw error;
      throw new AssistedError('STORAGE_UNAVAILABLE');
    }
  }
}
