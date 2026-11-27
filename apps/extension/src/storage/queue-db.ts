import { z } from 'zod';
import {
  AuditSchema,
  GatewayError,
  JobRecordSchema,
  QUEUE_LIMITS,
  emptyState,
  type QueueRepository,
  type QueueState,
} from '../queue/model';

export const QUEUE_DATABASE = 'gateway.queue.v1';
const ControlSchema = z
  .object({
    paused: z.boolean(),
    nextOrder: z.number().int().positive(),
    nextEvent: z.number().int().positive(),
  })
  .strict();
function request<T>(value: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    value.onsuccess = () => resolve(value.result);
    value.onerror = () => reject(value.error);
  });
}

export class IndexedDbQueue implements QueueRepository {
  private database: Promise<IDBDatabase> | undefined;
  private open() {
    if (!this.database)
      this.database = new Promise<IDBDatabase>((resolve, reject) => {
        let abandoned = false;
        const opening = indexedDB.open(QUEUE_DATABASE, 1);
        opening.onupgradeneeded = () => {
          const db = opening.result;
          const jobs = db.createObjectStore('jobs', { keyPath: 'job.jobId' });
          jobs.createIndex(
            'sourceKey',
            ['job.sourceSystem', 'job.idempotencyKey'],
            { unique: true },
          );
          jobs.createIndex('order', 'order', { unique: true });
          db.createObjectStore('events', { keyPath: 'eventId' });
          db.createObjectStore('meta');
        };
        opening.onerror = () => {
          abandoned = true;
          this.database = undefined;
          reject(new GatewayError('STORAGE_UNAVAILABLE'));
        };
        opening.onblocked = () => {
          abandoned = true;
          this.database = undefined;
          reject(new GatewayError('STORAGE_UNAVAILABLE'));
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
      }).catch((error: unknown) => {
        this.database = undefined;
        throw error instanceof GatewayError
          ? error
          : new GatewayError('STORAGE_UNAVAILABLE');
      });
    return this.database;
  }
  async mutate<T>(change: (state: QueueState) => T): Promise<T> {
    let tx: IDBTransaction;
    try {
      const db = await this.open();
      tx = db.transaction(['jobs', 'events', 'meta'], 'readwrite');
    } catch {
      throw new GatewayError('STORAGE_UNAVAILABLE');
    }
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () =>
        reject(new GatewayError('STORAGE_UNAVAILABLE'));
    });
    // Attach a handler immediately: an aborted request must not produce an unhandled rejection.
    void done.catch(() => {});
    try {
      const jobs = tx.objectStore('jobs'),
        events = tx.objectStore('events'),
        meta = tx.objectStore('meta');
      const [rawJobs, rawEvents, rawControl] = await Promise.all([
        request(jobs.getAll(undefined, QUEUE_LIMITS.jobs + 1)),
        request(events.getAll(undefined, QUEUE_LIMITS.events + 1)),
        request(meta.get('control')),
      ]);
      if (
        rawJobs.length > QUEUE_LIMITS.jobs ||
        rawEvents.length > QUEUE_LIMITS.events
      )
        throw new GatewayError('STORAGE_UNAVAILABLE');
      const state: QueueState = {
        jobs: rawJobs.map((job) => JobRecordSchema.parse(job)),
        events: rawEvents
          .map((event) => AuditSchema.parse(event))
          .sort((a, b) => a.order - b.order),
        control:
          rawControl === undefined
            ? emptyState().control
            : ControlSchema.parse(rawControl),
      };
      const versions = new Map(
        state.jobs.map((job) => [job.job.jobId, job.revision]),
      );
      const previousEvents = new Set(
        state.events.map((event) => event.eventId),
      );
      // Callback is synchronous: no provider, network, timer or unrelated await may enter this transaction.
      const result = change(state);
      if (result instanceof Promise) throw new GatewayError('INVALID_REQUEST');
      if (
        state.jobs.length > QUEUE_LIMITS.jobs ||
        state.events.length > QUEUE_LIMITS.events
      )
        throw new GatewayError('QUEUE_FULL');
      const remaining = new Set(state.jobs.map((job) => job.job.jobId));
      for (const id of versions.keys()) if (!remaining.has(id)) jobs.delete(id);
      for (const job of state.jobs)
        if (versions.get(job.job.jobId) !== job.revision)
          jobs.put(JobRecordSchema.parse(job));
      const eventIds = new Set(state.events.map((event) => event.eventId));
      for (const id of previousEvents) if (!eventIds.has(id)) events.delete(id);
      for (const event of state.events)
        if (!previousEvents.has(event.eventId))
          events.add(AuditSchema.parse(event));
      meta.put(ControlSchema.parse(state.control), 'control');
      await done;
      return result;
    } catch (error) {
      try {
        tx.abort();
      } catch {
        /* Already complete/aborted. */
      }
      await done.catch(() => {});
      if (error instanceof GatewayError) throw error;
      throw new GatewayError('STORAGE_UNAVAILABLE');
    }
  }
}
