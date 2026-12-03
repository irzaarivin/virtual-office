import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import path from 'node:path';

const clip = (s, n = 90) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};

/** Maps one Codex thread item to what the office shows. Accepts both `type` and legacy `item_type`. */
export function describeItem(item = {}) {
  switch (item.type ?? item.item_type) {
    case 'command_execution': return { status: 'working', msg: 'Menjalankan: ' + clip(item.command) };
    case 'file_change': return { status: 'working', msg: Array.isArray(item.changes) ? `Mengedit ${item.changes.length} file` : 'Mengedit file' };
    case 'mcp_tool_call': return { status: 'working', msg: 'Memanggil tool: ' + clip(`${item.server ?? ''} ${item.tool ?? ''}`) };
    case 'web_search': return { status: 'working', msg: 'Mencari di web: ' + clip(item.query) };
    case 'todo_list': return { status: 'working', msg: 'Memperbarui rencana' };
    case 'reasoning': return { status: 'thinking', msg: 'Berpikir' };
    case 'agent_message': case 'assistant_message': return { status: 'working', msg: 'Menulis jawaban' };
    default: return null;
  }
}

/**
 * One Codex "session" per employee. Each prompt is a `codex exec --json` process; the first one creates a
 * thread, later ones `resume <thread_id>` so context is kept. After a turn ends the employee WAITS (status
 * stays completed/error) until the user acts: there are no timers that change status by themselves.
 */
export class CodexRunner {
  #runs = new Map();
  onThread = () => {}; // (employeeId, threadId|null) => void  -- set by Office to persist the session id

  constructor(hub, { bin = 'codex', timeoutMs = 30 * 60_000 } = {}) {
    if (/[\\/]/.test(bin)) bin = path.resolve(bin); // children run in the employee's cwd, so resolve now
    Object.assign(this, { hub, bin, timeoutMs });
  }

  #cmd(args) { return /\.(c|m)?js$/.test(this.bin) ? [process.execPath, [this.bin, ...args]] : [this.bin, args]; }

  /** Resolves to the CLI version string, or null when Codex is not available on this host. */
  probe() {
    return new Promise((resolve) => {
      const [cmd, args] = this.#cmd(['--version']);
      let out = '';
      const c = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'] });
      c.stdout.on('data', (d) => (out += d));
      c.on('error', () => resolve(null));
      c.on('close', (code) => resolve(code === 0 ? out.trim() || 'unknown' : null));
      setTimeout(() => { c.kill(); resolve(null); }, 5000).unref();
    });
  }

  /** Busy = a turn is in progress. After turn.completed the process may still be exiting; that is NOT busy (the UI already says "selesai"). */
  isBusy(id) { const r = this.#runs.get(id); return !!r && !r.settled; }

  #emit(id, status, task, message) {
    const e = this.hub.get(id);
    if (!e || (e.status === status && e.last.msg === message && (task === undefined || task === e.task))) return;
    this.hub.apply(id, { status, task, message });
  }

  #settle(id, run, status, message) {
    if (run.settled) return;
    run.settled = true;
    this.#emit(id, status, undefined, message);
    if (status === 'error') this.hub.addTranscript(id, { role: 'error', text: message });
  }

  start(id, rawPrompt) {
    if (this.isBusy(id)) throw Object.assign(new Error('Karyawan masih bekerja'), { status: 409 });
    let prompt = String(rawPrompt).trim();
    if (prompt.startsWith('-')) prompt = 'Tugas: ' + prompt; // never let a prompt be parsed as a CLI flag
    this.hub.clearReply(id);
    this.hub.addTranscript(id, { role: 'user', text: prompt });
    this.#emit(id, 'thinking', clip(prompt, 80), 'Mengirim perintah ke Codex');
    this.#launch(id, prompt, this.hub.get(id).threadId);
  }

  #launch(id, prompt, threadId) {
    const emp = this.hub.get(id);
    // Flags go BEFORE `resume` (the resume subcommand does not take them itself).
    const args = ['exec', '--json', '--sandbox', emp.sandbox || 'workspace-write', '--skip-git-repo-check'];
    if (emp.model) args.push('--model', emp.model);
    if (threadId) args.push('resume', threadId);
    args.push(prompt);

    const old = this.#runs.get(id); // a finished turn whose process is still shutting down: replace it
    if (old) { old.superseded = true; this.#kill(old); }
    const run = { settled: false, stopped: false, done: false, sawEvent: false, resumed: !!threadId, err: null, stderr: '' };
    this.#runs.set(id, run);
    const [cmd, argv] = this.#cmd(args);
    const child = spawn(cmd, argv, { cwd: emp.cwd, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
    run.child = child;
    run.timer = setTimeout(() => { run.err = 'Waktu habis'; this.#kill(run); }, this.timeoutMs);

    createInterface({ input: child.stdout }).on('line', (line) => {
      let ev;
      try { ev = JSON.parse(line); } catch { return; }
      run.sawEvent = true;
      this.#onEvent(id, run, ev);
    });
    child.stderr.on('data', (d) => { run.stderr = (run.stderr + d).slice(-2000); });
    child.on('error', (e) => { run.err = `Tidak bisa menjalankan codex: ${e.message}`; finish(null); });
    child.on('close', (code) => finish(code));

    const finish = (code) => {
      if (run.done) return;
      run.done = true;
      clearTimeout(run.timer);
      if (this.#runs.get(id) === run) this.#runs.delete(id);
      if (run.superseded) return; // killed on purpose to make room for the next prompt
      const cur = this.hub.get(id);
      if (!cur || cur.status === 'offline') return; // employee removed or sent on leave meanwhile
      if (run.stopped) {
        this.hub.addTranscript(id, { role: 'system', text: 'Dihentikan oleh pengguna' });
        this.hub.apply(id, { status: 'idle', message: 'Dihentikan, menunggu perintah' });
        return;
      }
      if (code !== 0 && run.resumed && !run.sawEvent && !run.settled) { // saved session is gone: start a fresh one
        this.hub.addTranscript(id, { role: 'system', text: 'Sesi lama tidak ditemukan. Memulai sesi baru.' });
        this.onThread(id, null);
        this.#launch(id, prompt, null);
        return;
      }
      if (code === 0) this.#settle(id, run, 'completed', 'Selesai');
      else this.#settle(id, run, 'error', clip(run.err || run.stderr.split('\n').filter(Boolean).pop() || `codex berhenti dengan kode ${code}`, 160));
    };
  }

  #onEvent(id, run, ev) {
    switch (ev.type) {
      case 'thread.started':
        if (ev.thread_id && ev.thread_id !== this.hub.get(id)?.threadId) this.onThread(id, ev.thread_id);
        break;
      case 'turn.started': if (!run.settled) this.#emit(id, 'thinking', undefined, 'Codex mulai bekerja'); break;
      case 'item.started': case 'item.updated': case 'item.completed': {
        const item = ev.item ?? {}, d = describeItem(item);
        if (d && !run.settled) this.#emit(id, d.status, undefined, d.msg);
        if (ev.type === 'item.completed' && (item.type ?? item.item_type) === 'agent_message' && item.text) { this.hub.addTranscript(id, { role: 'agent', text: item.text }); this.hub.setReply(id, item.text); }
        break;
      }
      case 'turn.completed': this.#settle(id, run, 'completed', 'Selesai'); break;
      case 'turn.failed':
        run.err = ev.error?.message || run.err || 'Giliran gagal';
        this.#settle(id, run, 'error', clip(run.err, 160));
        break;
      case 'error': run.err = ev.message || run.err; break; // may be transient; decided on turn.failed / exit code
    }
  }

  #kill(run) { run.child.kill('SIGTERM'); setTimeout(() => run.child.kill('SIGKILL'), 3000).unref(); }

  stop(id) {
    const run = this.#runs.get(id);
    if (!run || run.settled) return false; // nothing in progress to stop
    run.stopped = true;
    this.#kill(run);
    return true;
  }
  stopAll() { for (const run of this.#runs.values()) { run.stopped = true; this.#kill(run); } }
}
