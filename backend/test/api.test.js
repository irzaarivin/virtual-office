import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp, ROOT } from '../src/app.js';
import { OfficeConfig } from '../src/office-config.js';
import { describeItem } from '../src/codex-runner.js';

process.env.FAKE_STEP_MS = '40';
const fake = path.join(ROOT, 'tools', 'fake-codex.mjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vo-'));
const dataFile = path.join(tmp, 'data', 'employees.json'), wsRoot = path.join(tmp, 'ws');
const mk = (extra = {}) => createApp({ codexBin: fake, dataFile, roots: [wsRoot], usersFile: path.join(tmp, 'users.json'), officeConfig: new OfficeConfig({ file: path.join(tmp, 'office.json') }), ...extra });
let app, port, token = '';

const call = (p, method, url, { body, headers = {}, anon = false } = {}) => new Promise((resolve, reject) => {
  const data = body === undefined ? undefined : JSON.stringify(body);
  const r = http.request({ host: '127.0.0.1', port: p, method, path: url, headers: { ...(data ? { 'content-type': 'application/json' } : {}), 'x-office-key': app.officeConfig.key, ...(token && !anon ? { authorization: `Bearer ${token}` } : {}), ...headers } }, (res) => {
    let s = ''; res.on('data', (c) => (s += c));
    res.on('end', () => { let j; try { j = JSON.parse(s); } catch { /* not json */ } resolve({ status: res.statusCode, json: j, text: s, headers: res.headers }); });
  });
  r.on('error', reject); if (data) r.write(data); r.end();
});
const api = (m, u, body) => call(port, m, u, { body });
const until = async (fn, ms = 8000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 25)); } };
const emp = async (id) => (await api('GET', `/api/employees/${id}`)).json;
const waitStatus = (id, s) => until(async () => (await emp(id)).status === s);
const hire = async (name, extra = {}) => { const r = await api('POST', '/api/employees', { name, cwd: name.toLowerCase(), ...extra }); assert.equal(r.status, 201, r.text); return r.json; };

async function signIn() {
  const r = await call(port, 'POST', '/api/auth/login', { body: { username: 'admin', password: 'rahasia123' }, anon: true });
  assert.equal(r.status, 200, r.text);
  token = r.json.token;
}
before(async () => { app = mk(); await app.auth.users.add('admin', 'rahasia123'); ({ port } = await app.start({ port: 0 })); await signIn(); });
after(async () => { await app.stop(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('describeItem maps Codex items to office statuses', () => {
  assert.equal(describeItem({ type: 'command_execution', command: 'ls' }).status, 'working');
  assert.equal(describeItem({ item_type: 'reasoning' }).status, 'thinking');
  assert.equal(describeItem({ type: 'unknown' }), null);
});

test('office starts EMPTY; the backend serves only the API (no pages, no static files)', async () => {
  assert.deepEqual((await api('GET', '/api/employees')).json, []);
  const info = (await api('GET', '/api/office')).json;
  assert.equal(info.capacity, 6); assert.equal(info.codex, 'codex-cli 0.0.0-fake'); assert.match(info.name, /\S/);
  for (const u of ['/', '/index.html', '/js/main.js', '/login']) { const r = await call(port, 'GET', u); assert.equal(r.status, 404, u); assert.match(r.json.error, /API saja/); }
});

test('guards: bad Host, non-JSON POST, unknown employee, validation, workspace escape', async () => {
  assert.equal((await call(port, 'GET', '/api/employees', { headers: { host: 'evil.example' } })).status, 403);
  assert.equal((await call(port, 'POST', '/api/employees')).status, 415);
  assert.equal((await api('POST', '/api/employees/nope/stop', {})).status, 404);
  assert.equal((await api('POST', '/api/employees', { name: '', cwd: 'a' })).status, 400);
  assert.equal((await api('POST', '/api/employees', { name: 'X', cwd: '../../etc' })).status, 400);
  assert.equal((await api('POST', '/api/employees', { name: 'X', cwd: '/etc' })).status, 400);
  assert.equal((await api('POST', '/api/employees', { name: 'X', cwd: 'a', sandbox: 'danger-full-access' })).status, 400);
});

test('hire -> prompt -> completed and WAITS (no auto idle); second prompt resumes the same session', async () => {
  const budi = await hire('Budi', { role: 'Backend' });
  assert.equal(budi.status, 'idle'); assert.equal(budi.desk, 0); assert.ok(fs.existsSync(path.join(wsRoot, 'budi')));
  assert.equal((await api('POST', `/api/employees/${budi.id}/prompt`, { prompt: 'tambah tes' })).status, 200);
  assert.equal((await api('POST', `/api/employees/${budi.id}/prompt`, { prompt: 'lagi' })).status, 409, 'busy');
  await waitStatus(budi.id, 'completed');
  await new Promise((r) => setTimeout(r, 400));
  const d1 = await emp(budi.id);
  assert.equal(d1.status, 'completed', 'must keep waiting for the user, not return to idle by itself');
  assert.ok(d1.threadId?.startsWith('fake-'));
  assert.deepEqual(d1.transcript.filter((t) => t.role !== 'system').map((t) => t.role), ['user', 'agent']);

  await api('POST', `/api/employees/${budi.id}/prompt`, { prompt: 'lanjutkan' });
  await until(async () => (await emp(budi.id)).transcript.filter((t) => t.role === 'agent').length === 2);
  const d2 = await emp(budi.id);
  assert.equal(d2.threadId, d1.threadId, 'same session');
  assert.match(d2.transcript.at(-1).text, /sesi dilanjutkan/);
});

test('prompting right after "selesai" works even while Codex is still exiting (no false "masih bekerja")', async () => {
  process.env.FAKE_LINGER_MS = '800';
  try {
    const { id } = await hire('Lambat');
    await api('POST', `/api/employees/${id}/prompt`, { prompt: 'satu' });
    await waitStatus(id, 'completed');
    assert.equal(app.runner.isBusy(id), false, 'a finished turn is not busy, although its process is still alive');
    assert.equal((await api('POST', `/api/employees/${id}/new-session`, {})).status, 200, 'new session is allowed at once');
    await api('POST', `/api/employees/${id}/prompt`, { prompt: 'dua' });
    assert.equal((await api('POST', `/api/employees/${id}/prompt`, { prompt: 'tiga' })).status, 409, 'a turn in progress still blocks');
    await until(async () => (await emp(id)).transcript.some((t) => t.role === 'agent' && /Selesai: dua/.test(t.text)));
    await waitStatus(id, 'completed');
    assert.equal((await api('POST', `/api/employees/${id}/prompt`, { prompt: 'empat' })).status, 200, 'immediately again while the previous process lingers');
    await api('POST', `/api/employees/${id}/stop`, {});
    await waitStatus(id, 'idle');
    await api('DELETE', `/api/employees/${id}`);
  } finally { delete process.env.FAKE_LINGER_MS; }
});

test('live SSE: snapshot first, then thinking -> working -> completed for a second employee', async () => {
  const sari = await hire('Sari'); assert.equal(sari.desk, 1);
  const seen = []; let snap = null, buf = '';
  const sse = http.get({ host: '127.0.0.1', port, path: '/api/events', headers: { authorization: `Bearer ${token}`, 'x-office-key': app.officeConfig.key } }, (res) => res.on('data', (c) => {
    buf += c; let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      const type = /^event: (.+)$/m.exec(block)?.[1], data = /^data: (.+)$/m.exec(block)?.[1];
      if (type === 'snapshot') snap = JSON.parse(data); else if (type === 'status' && JSON.parse(data).id === sari.id) seen.push(JSON.parse(data).status);
    }
  }));
  await until(() => snap);
  assert.equal(snap.employees.length, 2);
  await api('POST', `/api/employees/${sari.id}/prompt`, { prompt: 'cek' });
  await until(() => seen.at(-1) === 'completed');
  sse.destroy();
  assert.ok(seen.indexOf('thinking') < seen.indexOf('working'));
});

test('stop -> idle (session kept); new-session forgets thread; failed run -> error and waits', async () => {
  const { id } = await hire('Rina');
  await api('POST', `/api/employees/${id}/prompt`, { prompt: 'slow job' });
  await until(async () => (await emp(id)).threadId); // Codex has really started the session
  assert.equal((await api('POST', `/api/employees/${id}/new-session`, {})).status, 409, 'cannot reset while busy');
  assert.equal((await api('POST', `/api/employees/${id}/stop`, {})).json.stopped, true);
  await waitStatus(id, 'idle');
  const kept = (await emp(id)).threadId; assert.ok(kept);
  await api('POST', `/api/employees/${id}/new-session`, {});
  assert.equal((await emp(id)).threadId, null);
  await api('POST', `/api/employees/${id}/prompt`, { prompt: 'please fail' });
  await waitStatus(id, 'error');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await emp(id)).status, 'error', 'error also waits for the user');
  assert.match((await emp(id)).transcript.at(-1).text, /Tes gagal/);
});

test('leave closes Codex (offline, prompt refused); recall resumes; remove frees the desk', async () => {
  const { id } = await hire('Doni');
  await api('POST', `/api/employees/${id}/prompt`, { prompt: 'ok' }); await waitStatus(id, 'completed');
  const tid = (await emp(id)).threadId;
  await api('POST', `/api/employees/${id}/leave`, {});
  const off = await emp(id); assert.equal(off.status, 'offline'); assert.equal(off.connected, false);
  assert.equal((await api('POST', `/api/employees/${id}/prompt`, { prompt: 'x' })).status, 409);
  await api('POST', `/api/employees/${id}/recall`, {});
  assert.equal((await emp(id)).status, 'idle'); assert.equal((await emp(id)).threadId, tid);
  const desk = (await emp(id)).desk;
  assert.equal((await api('DELETE', `/api/employees/${id}`)).status, 200);
  assert.equal((await api('GET', `/api/employees/${id}`)).status, 404);
  assert.equal((await hire('Eko')).desk, desk, 'freed desk is reused');
});

test('capacity is enforced, names are unique', async () => {
  const names = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'];
  let added = 0;
  for (const n of names) { const r = await api('POST', '/api/employees', { name: n, cwd: n }); if (r.status === 201) added++; else { assert.equal(r.status, 409); break; } }
  assert.equal((await api('GET', '/api/employees')).json.length, 6);
  assert.equal((await api('POST', '/api/employees', { name: 'budi', cwd: 'x' })).status, 409);
  assert.ok(added < 6);
});

test('roster persists across restart: everyone on leave (office empty), session id kept, recall resumes', async () => {
  const before = (await api('GET', '/api/employees')).json.find((e) => e.name === 'Budi');
  await app.stop();
  app = mk(); ({ port } = await app.start({ port: 0 }));
  assert.equal((await api('GET', '/api/employees')).status, 401, 'sessions do not survive a restart');
  await signIn();
  const list = (await api('GET', '/api/employees')).json;
  assert.equal(list.length, 6);
  assert.ok(list.every((e) => e.status === 'offline'));
  const budi = list.find((e) => e.name === 'Budi');
  assert.equal(budi.threadId, before.threadId); assert.equal(budi.desk, before.desk);
  await api('POST', `/api/employees/${budi.id}/recall`, {});
  await api('POST', `/api/employees/${budi.id}/prompt`, { prompt: 'setelah restart' });
  await until(async () => (await emp(budi.id)).transcript.some((t) => /setelah restart.*sesi dilanjutkan/.test(t.text)));
});

test('missing saved session falls back to a fresh one instead of failing', async () => {
  const budi = (await api('GET', '/api/employees')).json.find((e) => e.name === 'Budi');
  app.hub.patch(budi.id, { threadId: 'missing-thread' });
  await waitStatus(budi.id, 'idle').catch(() => {}); // may already be idle/completed
  await until(async () => ['idle', 'completed', 'error'].includes((await emp(budi.id)).status));
  await api('POST', `/api/employees/${budi.id}/prompt`, { prompt: 'coba lagi' });
  await until(async () => (await emp(budi.id)).transcript.some((t) => /Sesi lama tidak ditemukan/.test(t.text)));
  await until(async () => (await emp(budi.id)).status === 'completed');
  assert.notEqual((await emp(budi.id)).threadId, 'missing-thread');
});
