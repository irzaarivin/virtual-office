import crypto from 'node:crypto';
import fs from 'node:fs';
import { httpError } from './errors.js';

const BUSY = new Set(['working', 'thinking']);
const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/**
 * The "HR department": employee lifecycle on top of Hub (state), CodexRunner (sessions) and EmployeeStore (persistence).
 *   add -> idle (waiting)   prompt -> thinking/working -> completed|error (waiting)   stop -> idle
 *   newSession -> idle, thread forgotten   leave -> offline, Codex closed   recall -> idle   remove -> gone
 */
export class Office {
  constructor({ hub, runner, store, workspaces, capacity = 6, allowFullAccess = false }) {
    Object.assign(this, { hub, runner, store, workspaces, capacity, allowFullAccess, codex: null });
    runner.onThread = (id, threadId) => { this.hub.patch(id, { threadId }); this.#persist(); };
  }

  /** Restores the roster. Everyone starts on leave: the office is empty until the user calls someone back. */
  init() {
    const ids = new Set(), desks = new Set();
    for (const rec of this.store.load()) {
      if (!rec?.id || ids.has(rec.id) || !Number.isInteger(rec.desk) || rec.desk < 0 || rec.desk >= this.capacity || desks.has(rec.desk)) continue;
      ids.add(rec.id); desks.add(rec.desk);
      this.hub.add(rec, { status: 'offline', message: 'Libur. Panggil kembali untuk bekerja.' });
    }
  }

  #persist() { this.store.save(this.hub.list()); }
  #get(id) { const e = this.hub.get(id); if (!e) throw httpError(404, 'Karyawan tidak ditemukan'); return e; }

  add(input = {}) {
    if (!this.codex) throw httpError(503, 'Codex CLI belum terpasang di host ini');
    const name = clean(input.name, 40);
    if (!name) throw httpError(400, 'Nama wajib diisi');
    const all = this.hub.list();
    if (all.some((e) => e.name.toLowerCase() === name.toLowerCase())) throw httpError(409, 'Nama sudah dipakai karyawan lain');
    const used = new Set(all.map((e) => e.desk));
    let desk = 0;
    while (used.has(desk)) desk++;
    if (desk >= this.capacity) throw httpError(409, `Kantor penuh (maksimal ${this.capacity} karyawan)`);
    const sandbox = input.sandbox ?? 'workspace-write';
    if (!['read-only', 'workspace-write', ...(this.allowFullAccess ? ['danger-full-access'] : [])].includes(sandbox)) throw httpError(400, 'Izin tidak valid');
    const cwd = this.workspaces.resolve(input.cwd); // anywhere on this machine, minus the protected places
    const emp = { id: 'e-' + crypto.randomUUID().slice(0, 8), name, role: clean(input.role, 40), desk, cwd, sandbox, model: clean(input.model, 60), threadId: null };
    this.hub.add(emp, { status: 'idle', message: 'Siap, menunggu perintah' });
    this.hub.addTranscript(emp.id, { role: 'system', text: `${name} bergabung. Folder kerja: ${cwd}` });
    this.#persist();
    return this.hub.view(emp.id);
  }

  prompt(id, text) {
    const e = this.#get(id);
    if (e.status === 'offline') throw httpError(409, 'Karyawan sedang libur. Panggil kembali dulu.');
    if (this.runner.isBusy(id)) throw httpError(409, 'Karyawan masih bekerja. Tunggu selesai atau tekan Hentikan.');
    const prompt = String(text ?? '').trim();
    if (!prompt || prompt.length > 8000) throw httpError(400, 'Perintah harus 1-8000 karakter');
    let dir; // the folder may have vanished or been swapped for a symlink since hiring: re-check before every run
    try { dir = fs.realpathSync(e.cwd); } catch { throw httpError(409, `Folder kerja tidak ditemukan lagi: ${e.cwd}`); }
    const why = this.workspaces.blockReason(dir);
    if (why) throw httpError(403, why);
    this.runner.start(id, prompt);
  }

  stop(id) { this.#get(id); return this.runner.stop(id); } // runner returns the employee to idle when the process exits

  newSession(id) {
    const e = this.#get(id);
    if (e.status === 'offline') throw httpError(409, 'Karyawan sedang libur');
    if (this.runner.isBusy(id)) throw httpError(409, 'Hentikan pekerjaan dulu sebelum memulai sesi baru');
    this.hub.patch(id, { threadId: null, lastReply: null });
    this.hub.addTranscript(id, { role: 'system', text: 'Sesi baru dimulai. Konteks sebelumnya dilupakan.' });
    this.hub.apply(id, { status: 'idle', task: '—', message: 'Sesi baru, menunggu perintah' });
    this.#persist();
  }

  leave(id) {
    this.#get(id);
    this.runner.stop(id);
    this.hub.apply(id, { status: 'offline', task: '—', message: 'Libur: Codex ditutup' });
    this.hub.addTranscript(id, { role: 'system', text: 'Diliburkan. Codex ditutup.' });
  }

  recall(id) {
    const e = this.#get(id);
    if (e.status !== 'offline') return;
    this.hub.apply(id, { status: 'idle', task: '—', message: 'Kembali bekerja, menunggu perintah' });
    this.hub.addTranscript(id, { role: 'system', text: e.threadId ? 'Kembali bekerja. Melanjutkan sesi sebelumnya.' : 'Kembali bekerja.' });
  }

  remove(id) {
    this.#get(id);
    this.runner.stop(id);
    this.hub.remove(id);
    this.#persist();
  }
}
