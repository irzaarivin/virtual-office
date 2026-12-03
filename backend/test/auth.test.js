import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp, ROOT } from '../src/app.js';
import { OfficeConfig, generateKey } from '../src/office-config.js';
import { hashPassword, verifyPassword, UserStore } from '../src/auth.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vo-auth-'));
let app, port, cfg;
const call = (method, url, { body, headers = {}, key = cfg.key, token, p = port } = {}) => new Promise((resolve, reject) => {
  const data = body === undefined ? undefined : JSON.stringify(body);
  const h = { ...(data ? { 'content-type': 'application/json' } : {}), ...(key ? { 'x-office-key': key } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers };
  const r = http.request({ host: '127.0.0.1', port: p, method, path: url, headers: h }, (res) => {
    let s = ''; res.on('data', (c) => (s += c));
    res.on('end', () => { let j; try { j = JSON.parse(s); } catch { /* not json */ } resolve({ status: res.statusCode, json: j, text: s, headers: res.headers }); });
  });
  r.on('error', reject); if (data) r.write(data); r.end();
});
const login = (username, password, extra) => call('POST', '/api/auth/login', { body: { username, password }, ...extra });
const mkApp = (opts = {}) => createApp({ codexBin: path.join(ROOT, 'tools', 'fake-codex.mjs'), dataFile: path.join(tmp, 'e.json'), roots: [path.join(tmp, 'ws')], usersFile: path.join(tmp, 'users.json'), officeConfig: cfg, ...opts });
const unlock = () => { for (const k of ['ip:127.0.0.1', 'user:admin']) app.auth.limiter.reset(k); };

before(async () => {
  cfg = new OfficeConfig({ file: path.join(tmp, 'office.json'), env: { OFFICE_NAME: 'Kantor Uji' } });
  app = mkApp({ limiterOptions: { max: 3, lockMs: 60_000 }, keyLimiterOptions: { max: 50, lockMs: 60_000 } });
  ({ port } = await app.start({ port: 0 }));
});
after(async () => { await app.stop(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('scrypt hashes are salted and verify only the right password', async () => {
  const a = await hashPassword('rahasia123'), b = await hashPassword('rahasia123');
  assert.notEqual(a, b); assert.match(a, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await verifyPassword('rahasia123', a), true);
  assert.equal(await verifyPassword('rahasia124', a), false);
  assert.equal(await verifyPassword('x', 'garbage'), false);
});

test('user store: validation and case-insensitive IDs', async () => {
  const st = new UserStore(path.join(tmp, 'u2.json'));
  await assert.rejects(st.add('ab', 'rahasia123'), /ID pengguna/);
  await assert.rejects(st.add('budi', 'pendek'), /minimal 8/);
  assert.equal(await st.add('  Budi ', 'rahasia123'), 'budi');
  await assert.rejects(st.add('BUDI', 'rahasia123'), /sudah ada/);
  assert.equal(fs.statSync(path.join(tmp, 'u2.json')).mode & 0o777, 0o600);
  assert.ok(!fs.readFileSync(path.join(tmp, 'u2.json'), 'utf8').includes('rahasia123'));
});

test('office key: generated once (0600), constant-time match, env override, rotation without restart', () => {
  const f = path.join(tmp, 'k.json'), c = new OfficeConfig({ file: f, env: {} });
  assert.match(c.key, /^vok_[\w-]{32}$/); assert.equal(fs.statSync(f).mode & 0o777, 0o600);
  assert.equal(c.matches(c.key), true); assert.equal(c.matches('vok_salah'), false); assert.equal(c.matches(undefined), false);
  assert.equal(new OfficeConfig({ file: f, env: {} }).key, c.key, 'stable across restarts');
  const old = c.key, fresh = c.rotate();
  assert.notEqual(fresh, old); assert.equal(c.matches(old), false); assert.equal(c.matches(fresh), true);
  assert.equal(new OfficeConfig({ file: f, env: { OFFICE_KEY: 'vok_dari_env_1234567' } }).matches('vok_dari_env_1234567'), true);
  assert.notEqual(generateKey(), generateKey());
});

test('the API is closed without the office key; only /api/health is public; the root is not a page', async () => {
  assert.deepEqual((await call('GET', '/api/health', { key: '' })).json, { ok: true, service: 'virtual-office' });
  for (const u of ['/api/auth/status', '/api/employees', '/api/office']) {
    const r = await call('GET', u, { key: '' }); assert.equal(r.status, 401, u); assert.equal(r.json.code, 'bad_key');
  }
  assert.equal((await call('GET', '/', { key: '' })).status, 404);
  const wrong = await call('GET', '/api/auth/status', { key: 'vok_salah' }); assert.equal(wrong.status, 401); assert.equal(wrong.json.code, 'bad_key');
  assert.equal((await call('GET', '/api/auth/status')).status, 200, 'right key resets the failure counter');
});

test('guessing the key is rate limited per IP', async () => {
  const k = mkApp({ keyLimiterOptions: { max: 3, lockMs: 60_000 } }); const { port: p } = await k.start({ port: 0 });
  for (let i = 0; i < 3; i++) await call('GET', '/api/auth/status', { p, key: 'vok_tebak' + i });
  const locked = await call('GET', '/api/auth/status', { p });
  assert.equal(locked.status, 429); assert.equal(locked.json.code, 'locked'); assert.ok(locked.json.retryAfter > 0, 'even the right key is refused while locked');
  await k.stop();
});

test('before login: key ok but no session -> no_session; status shows the office name and setup state', async () => {
  assert.deepEqual((await call('GET', '/api/auth/status')).json, { name: 'Kantor Uji', authenticated: false, username: null, setupRequired: true });
  const r = await call('GET', '/api/employees'); assert.equal(r.status, 401); assert.equal(r.json.code, 'no_session');
  assert.equal((await login('admin', 'rahasia123')).status, 401, 'cannot log in without accounts');
});

test('login: same answer for wrong password and unknown ID; success returns a Bearer token, no cookie', async () => {
  unlock(); await app.auth.users.add('admin', 'rahasia123');
  assert.equal((await call('GET', '/api/auth/status')).json.setupRequired, false);
  const bad = await login('admin', 'salahsalah'), unknown = await login('hantu', 'rahasia123');
  assert.equal(bad.status, 401); assert.equal(unknown.status, 401); assert.equal(bad.json.error, unknown.json.error, 'no user enumeration');
  const ok = await login('ADMIN', 'rahasia123');
  assert.equal(ok.status, 200); assert.equal(ok.json.username, 'admin'); assert.ok(ok.json.token.length > 30);
  assert.equal(ok.headers['set-cookie'], undefined);
  const token = ok.json.token;
  assert.equal((await call('GET', '/api/employees', { token })).status, 200);
  assert.equal((await call('GET', '/api/office', { token })).json.user, 'admin');
  assert.deepEqual((await call('GET', '/api/auth/status', { token })).json.authenticated, true);
  assert.equal((await call('GET', '/api/employees', { token: 'forged' })).status, 401);
  assert.equal((await call('GET', '/api/employees', { key: '', token })).status, 401, 'a valid session is useless without the key');
});

test('brute force on login: locked after 3 failures, even the right password is refused', async () => {
  unlock();
  for (let i = 0; i < 3; i++) await login('admin', 'salah' + i + 'xxx');
  const locked = await login('admin', 'rahasia123');
  assert.equal(locked.status, 429); assert.ok(locked.json.retryAfter > 0 && locked.json.retryAfter <= 60);
  unlock(); assert.equal((await login('admin', 'rahasia123')).status, 200);
});

test('CORS: only listed frontends get through; preflight needs no key; disallowed origins are refused even with the key', async () => {
  const good = 'http://localhost:8080', evil = 'http://evil.example';
  const pre = await call('OPTIONS', '/api/employees', { key: '', headers: { origin: good, 'access-control-request-method': 'POST' } });
  assert.equal(pre.status, 204); assert.equal(pre.headers['access-control-allow-origin'], good);
  assert.match(pre.headers['access-control-allow-headers'], /x-office-key/); assert.match(pre.headers['access-control-allow-headers'], /authorization/);
  assert.equal((await call('OPTIONS', '/api/employees', { key: '', headers: { origin: evil } })).status, 403);
  const ok = await call('GET', '/api/auth/status', { headers: { origin: good } });
  assert.equal(ok.status, 200); assert.equal(ok.headers['access-control-allow-origin'], good); assert.equal(ok.headers.vary, 'Origin');
  const bad = await call('GET', '/api/auth/status', { headers: { origin: evil } });
  assert.equal(bad.status, 403); assert.equal(bad.json.code, 'bad_origin'); assert.equal(bad.headers['access-control-allow-origin'], undefined);
  assert.equal((await call('POST', '/api/auth/logout', { body: {}, headers: { origin: evil } })).status, 403);
  const open = mkApp({ allowedOrigins: ['*'], officeConfig: cfg }); const { port: p2 } = await open.start({ port: 0 });
  assert.equal((await call('GET', '/api/auth/status', { p: p2, headers: { origin: evil } })).status, 200);
  await open.stop();
});

test('logout kills the session and closes its event stream', async () => {
  unlock();
  const token = (await login('admin', 'rahasia123')).json.token;
  let closed = false;
  const sse = http.get({ host: '127.0.0.1', port, path: '/api/events', headers: { authorization: `Bearer ${token}`, 'x-office-key': cfg.key } }, (res) => { res.on('data', () => {}); res.on('end', () => (closed = true)); });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal((await call('POST', '/api/auth/logout', { body: {}, token })).status, 200);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(closed, true, 'stream closed by logout'); sse.destroy();
  assert.equal((await call('GET', '/api/employees', { token })).status, 401, 'old token is dead');
});

test('sessions expire after idling; rotating the key locks out old frontends immediately', async () => {
  const a = mkApp({ sessionOptions: { idleMs: 150 } }); const { port: p } = await a.start({ port: 0 });
  const token = (await call('POST', '/api/auth/login', { p, body: { username: 'admin', password: 'rahasia123' } })).json.token;
  assert.equal((await call('GET', '/api/employees', { p, token })).status, 200);
  await new Promise((x) => setTimeout(x, 300));
  assert.equal((await call('GET', '/api/employees', { p, token })).status, 401);
  const oldKey = cfg.key; cfg.rotate();
  assert.equal((await call('GET', '/api/auth/status', { p, key: oldKey })).status, 401);
  assert.equal((await call('GET', '/api/auth/status', { p })).status, 200);
  await a.stop();
});
