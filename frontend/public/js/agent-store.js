import { STATUSES } from './config.js';

/**
 * Client-side mirror of the roster and every employee's live state. Only the live client writes to it
 * (from server events); characters and UI only read. Subscribers get { type, id } for
 * added | removed | updated | status | transcript.
 */
export class AgentStore {
  #emps = new Map();
  #subs = new Set();
  #emit(ev) { this.#subs.forEach((fn) => fn(ev)); }
  subscribe(fn) { this.#subs.add(fn); return () => this.#subs.delete(fn); }
  get(id) { return this.#emps.get(id); }
  list() { return [...this.#emps.values()]; }

  add(e) {
    if (this.#emps.has(e.id)) return this.patch(e);
    this.#emps.set(e.id, { ...e, transcript: null });
    this.#emit({ type: 'added', id: e.id });
  }
  patch(e) {
    const cur = this.#emps.get(e.id);
    if (!cur) return this.add(e);
    Object.assign(cur, e);
    this.#emit({ type: 'updated', id: e.id });
  }
  remove(id) { if (this.#emps.delete(id)) this.#emit({ type: 'removed', id }); }
  /** Full sync (SSE snapshot, also after a reconnect): add new, patch known, drop vanished. */
  replaceAll(list) {
    const ids = new Set(list.map((e) => e.id));
    for (const id of [...this.#emps.keys()]) if (!ids.has(id)) this.remove(id);
    list.forEach((e) => this.patch(e));
  }
  apply({ id, status, task, message, t }) {
    const e = this.#emps.get(id);
    if (!e || !STATUSES.includes(status)) return;
    e.status = status;
    if (task !== undefined) e.task = task;
    e.connected = status !== 'offline';
    e.last = { t: t ?? Date.now(), msg: message || status };
    this.#emit({ type: 'status', id });
  }
  setTranscript(id, list) { const e = this.#emps.get(id); if (e) { e.transcript = list; this.#emit({ type: 'transcript', id }); } }
  appendTranscript(id, entry) { const e = this.#emps.get(id); if (e?.transcript) { e.transcript.push(entry); this.#emit({ type: 'transcript', id, entry }); } }
}
