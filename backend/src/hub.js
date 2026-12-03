import { EventEmitter } from 'node:events';
import { httpError } from './errors.js';

export const STATUSES = ['working', 'thinking', 'idle', 'completed', 'error', 'offline'];
const cap = (s, n = 200) => String(s).slice(0, n);

/**
 * Single source of truth for employees (= Codex sessions) and their live state.
 * Everything that happens is emitted as one 'change' stream: added | removed | updated | status | transcript.
 */
export class Hub extends EventEmitter {
  #emps = new Map();

  add(emp, { status = 'offline', message = 'Terdaftar' } = {}) {
    this.#emps.set(emp.id, {
      id: emp.id, name: emp.name, role: emp.role || '', desk: emp.desk, cwd: emp.cwd, sandbox: emp.sandbox, model: emp.model || '', threadId: emp.threadId || null,
      status, task: '—', connected: status !== 'offline', last: { t: Date.now(), msg: message }, lastReply: null, log: [], transcript: [],
    });
    this.emit('change', { type: 'added', employee: this.view(emp.id) });
  }
  remove(id) { if (this.#emps.delete(id)) this.emit('change', { type: 'removed', id }); }
  get(id) { return this.#emps.get(id); }
  /** Public shape (no log/transcript). */
  view(id) { const { log, transcript, ...pub } = this.#emps.get(id); return pub; }
  list() { return [...this.#emps.keys()].map((id) => this.view(id)); }
  detail(id) { const e = this.#emps.get(id); return { ...this.view(id), transcript: [...e.transcript], log: [...e.log] }; }

  patch(id, fields) {
    const e = this.#emps.get(id);
    if (!e) return;
    Object.assign(e, fields);
    this.emit('change', { type: 'updated', employee: this.view(id) });
  }

  apply(id, { status, task, message } = {}) {
    const e = this.#emps.get(id);
    if (!e) throw httpError(404, `Karyawan tidak ditemukan: ${id}`);
    if (!STATUSES.includes(status)) throw httpError(400, `Status tidak valid: ${status}`);
    e.status = status;
    if (task !== undefined) e.task = cap(task);
    e.connected = status !== 'offline';
    e.last = { t: Date.now(), msg: cap(message || status) };
    e.log.push(e.last);
    if (e.log.length > 50) e.log.shift();
    this.emit('change', { type: 'status', id, status, task: e.task, message: e.last.msg, t: e.last.t });
  }

  /** The employee's latest answer from Codex: shown as the speech bubble above the character. */
  setReply(id, text) { const e = this.#emps.get(id); if (e) this.patch(id, { lastReply: { t: Date.now(), text: cap(text, 8000) } }); }
  clearReply(id) { const e = this.#emps.get(id); if (e?.lastReply) this.patch(id, { lastReply: null }); }

  addTranscript(id, { role, text }) {
    const e = this.#emps.get(id);
    if (!e) return;
    const entry = { t: Date.now(), role, text: cap(text, 8000) };
    e.transcript.push(entry);
    if (e.transcript.length > 60) e.transcript.shift();
    this.emit('change', { type: 'transcript', id, entry });
  }
}
