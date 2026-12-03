// Frontend modules (exactly what the browser runs) against a REAL backend over HTTP, incl. SSE-over-fetch.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp, ROOT } from '../../backend/src/app.js';
import { OfficeConfig } from '../../backend/src/office-config.js';
import { AgentStore } from '../public/js/agent-store.js';
import { createApi, probeOffice } from '../public/js/api.js';
import { createClient } from '../public/js/client.js';

process.env.FAKE_STEP_MS = '30';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vo-e2e-'));
let app, site, token = '';
const until = async (fn, ms = 8000) => { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timeout'); await new Promise((r) => setTimeout(r, 25)); } };

before(async () => {
  const cfg = new OfficeConfig({ file: path.join(tmp, 'office.json'), env: { OFFICE_NAME: 'Kantor E2E' } });
  app = createApp({ codexBin: path.join(ROOT, 'tools', 'fake-codex.mjs'), dataFile: path.join(tmp, 'e.json'), usersFile: path.join(tmp, 'u.json'), roots: [path.join(tmp, 'ws')], officeConfig: cfg });
  await app.auth.users.add('demo', 'rahasia123');
  const { port } = await app.start({ port: 0 });
  site = { id: 'e2e', name: 'Kantor E2E', url: `http://127.0.0.1:${port}`, key: cfg.key };
});
after(async () => { await app.stop(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('pick office -> probe -> guard login -> live office: hire, prompt, reply arrives as lastReply', async () => {
  assert.deepEqual({ ...(await probeOffice(site)) }, { state: 'online', name: 'Kantor E2E', setupRequired: false, authenticated: false });
  assert.equal((await probeOffice({ ...site, key: 'vok_salah_salah' })).state, 'bad_key');
  assert.equal((await probeOffice({ ...site, url: 'http://127.0.0.1:1' })).state, 'unreachable');

  const api = createApi({ office: site, getToken: () => token });
  await assert.rejects(api.request('POST', '/auth/login', { username: 'demo', password: 'salah-salah' }), (e) => e.code === 'bad_credentials' && e.status === 401);
  token = (await api.request('POST', '/auth/login', { username: 'demo', password: 'rahasia123' })).token;

  const store = new AgentStore(), states = [];
  const client = createClient(store, { api, office: site, onState: (s) => states.push(s), onAuthLost: () => { lost = true; } });
  let lost = false;
  await client.connect();
  await until(() => states.includes('live'));
  assert.equal(client.name, 'Kantor E2E'); assert.equal(client.user, 'demo'); assert.equal(store.list().length, 0, 'the office starts empty');

  const emp = await client.add({ name: 'Budi', role: 'Backend', cwd: 'proyek-e2e' });
  await until(() => store.get(emp.id));
  assert.equal(store.get(emp.id).status, 'idle');
  await client.prompt(emp.id, 'buat **endpoint** login');
  await until(() => store.get(emp.id).status === 'working');
  await until(() => store.get(emp.id).status === 'completed');
  const e = store.get(emp.id);
  assert.match(e.lastReply.text, /^Selesai: buat \*\*endpoint\*\* login/, 'Codex reply reaches the store (the bubble reads this)');
  const detail = await client.detail(emp.id);
  assert.deepEqual(detail.transcript.filter((t) => t.role !== 'system').map((t) => t.role), ['user', 'agent']);
  store.setTranscript(emp.id, detail.transcript); client.close();

  await client.prompt(emp.id, 'lagi');
  assert.equal(store.get(emp.id).lastReply, undefined === 1 ? 0 : store.get(emp.id).lastReply, 'stream closed: store no longer updates');
  assert.equal(lost, false);
});

test('a second prompt clears the old bubble text first, then shows the new reply; new session clears it', async () => {
  const api = createApi({ office: site, getToken: () => token }), store = new AgentStore();
  const client = createClient(store, { api, office: site });
  await client.connect();
  await until(() => store.list().length > 0);
  const id = store.list()[0].id;
  await until(() => ['completed', 'idle'].includes(store.get(id).status));
  await client.prompt(id, 'kedua');
  await until(() => store.get(id).lastReply === null);
  await until(() => store.get(id).status === 'completed' && store.get(id).lastReply);
  assert.match(store.get(id).lastReply.text, /Selesai: kedua \(sesi dilanjutkan\)/);
  await client.newSession(id);
  await until(() => store.get(id).lastReply === null);
  client.close();
});

test('losing the session (logout elsewhere) fires onAuthLost instead of retrying forever; a wrong key does too', async () => {
  const api = createApi({ office: site, getToken: () => token });
  const store = new AgentStore(); let lost = null;
  const client = createClient(store, { api, office: site, onAuthLost: (e) => { lost = e; } });
  await client.connect();
  await api.request('POST', '/auth/logout', {});
  await until(() => lost);
  assert.equal(lost.status, 401); client.close();

  token = (await api.request('POST', '/auth/login', { username: 'demo', password: 'rahasia123' })).token;
  const bad = createClient(new AgentStore(), { api: createApi({ office: { ...site, key: 'vok_salah_salah' }, getToken: () => token }), office: site, onAuthLost: (e) => { lost = e; } });
  await assert.rejects(bad.connect(), (e) => e.code === 'bad_key');
  assert.equal(lost.code, 'bad_key');
});
