import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp, ROOT } from '../src/app.js';
import { OfficeConfig } from '../src/office-config.js';
import { createWorkspacePolicy } from '../src/workspaces.js';

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'vo-ws-')));
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const home = dir('home'), appDir = dir('app'), ws = dir('ws'), elsewhere = dir('elsewhere', 'proyek');
dir('home', '.ssh'); dir('home', 'projects', 'web'); dir('app', 'src'); dir('app', 'data'); dir('elsewhere', '.hidden-dir'); dir('elsewhere', 'Beta'); dir('elsewhere', 'alpha');
fs.writeFileSync(path.join(appDir, 'data', 'users.json'), '{}');
fs.writeFileSync(path.join(elsewhere, 'file.txt'), 'not a folder');
const policy = (extra = {}) => createWorkspacePolicy({ roots: [ws], protectedPaths: [path.join(appDir, 'data', 'users.json')], appRoot: appDir, home, ...extra });
const refuses = (p, input, re) => assert.throws(() => p.resolve(input), (e) => e.status === 400 && re.test(e.message), `${input}`);

test('any folder on the machine is accepted (absolute, ~, symlink to a fine place)', () => {
  const p = policy();
  assert.equal(p.resolve(elsewhere), elsewhere);
  assert.equal(p.resolve('~/projects/web'), path.join(home, 'projects', 'web'));
  fs.symlinkSync(elsewhere, path.join(tmp, 'link-ok'), 'dir');
  assert.equal(p.resolve(path.join(tmp, 'link-ok')), elsewhere, 'symlinks are resolved to the real folder');
});

test('dangerous places are refused: roots, system dirs, secrets, the app and its data, and anything containing them', () => {
  const p = policy();
  refuses(p, '/', /root sistem/);
  refuses(p, '/etc', /sistem|rahasia/);
  if (fs.existsSync('/usr/lib')) refuses(p, '/usr/lib', /sistem|rahasia/);
  refuses(p, path.join(home, '.ssh'), /sistem|rahasia/);
  refuses(p, '~', /sistem|rahasia/); // contains ~/.ssh
  refuses(p, appDir, /data aplikasi/); // contains the account file
  refuses(p, path.join(appDir, 'data'), /data aplikasi/);
  refuses(p, path.join(appDir, 'src'), /folder aplikasi/);
  refuses(p, tmp, /data aplikasi|sistem|rahasia/); // ancestor of the app
  fs.symlinkSync('/etc', path.join(elsewhere, 'sneaky'), 'dir');
  refuses(p, path.join(elsewhere, 'sneaky'), /sistem|rahasia/); // a symlink does not launder a bad target
  assert.equal(p.blockReason(elsewhere), null);
});

test('input validation: missing, not a folder, new relative names stay under the default root', () => {
  const p = policy();
  refuses(p, '', /wajib/);
  refuses(p, path.join(tmp, 'tidak-ada'), /tidak ditemukan/);
  refuses(p, path.join(elsewhere, 'file.txt'), /bukan folder/);
  refuses(p, '../keluar', /harus berada di dalam/);
  const made = p.resolve('proyek-baru');
  assert.equal(made, path.join(ws, 'proyek-baru')); assert.ok(fs.statSync(made).isDirectory());
});

test('the app folder is only usable through a configured root (default workspaces/ lives inside it)', () => {
  const inner = dir('app', 'workspaces', 'x');
  const p = policy({ roots: [path.join(appDir, 'workspaces')] });
  assert.equal(p.resolve(inner), inner);
  refuses(p, path.join(appDir, 'src'), /folder aplikasi/);
});

test('RESTRICT_WORKSPACES brings back "only inside the roots"', () => {
  const p = policy({ restrict: true });
  refuses(p, elsewhere, /harus berada di dalam/);
  assert.equal(p.resolve('baru-lagi'), path.join(ws, 'baru-lagi'));
  assert.throws(() => p.browse(elsewhere), (e) => e.status === 403);
  assert.equal(p.browse(ws).parent, null, 'cannot browse above the root');
});

test('browse: folders only, sorted, hidden flagged, parent link, selectable verdict per folder', () => {
  const p = policy();
  const r = p.browse(path.join(tmp, 'elsewhere'));
  assert.deepEqual(r.entries.map((e) => e.name), ['alpha', 'Beta', '.hidden-dir', 'proyek'].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })));
  assert.equal(r.entries.find((e) => e.name === '.hidden-dir').hidden, true);
  assert.equal(r.parent, tmp); assert.equal(r.selectable.ok, true);
  assert.ok(!p.browse(elsewhere).entries.some((e) => e.name === 'file.txt'), 'files are not listed');
  assert.ok(p.browse(elsewhere).entries.some((e) => e.name === 'sneaky'), 'a symlink to a folder is listed (picking it is still refused)');
  assert.equal(p.browse(home).selectable.ok, false);
  assert.match(p.browse(home).selectable.reason, /rahasia/);
  assert.equal(p.browse('').path, home, 'starts at the home folder');
  assert.equal(p.browse('~/projects').path, path.join(home, 'projects'));
  assert.throws(() => p.browse('relatif'), (e) => e.status === 400);
  assert.throws(() => p.browse(path.join(tmp, 'nope')), (e) => e.status === 400);
  assert.equal(p.browse('/').parent, null);
});

// ---- through the HTTP API ---------------------------------------------------------------------------------------
let app, port, token = '';
const call = (method, url, body) => new Promise((resolve, reject) => {
  const data = body === undefined ? undefined : JSON.stringify(body);
  const r = http.request({ host: '127.0.0.1', port, method, path: url, headers: { ...(data ? { 'content-type': 'application/json' } : {}), 'x-office-key': app.officeConfig.key, ...(token ? { authorization: `Bearer ${token}` } : {}) } }, (res) => {
    let s = ''; res.on('data', (c) => (s += c));
    res.on('end', () => { let j; try { j = JSON.parse(s); } catch { /* not json */ } resolve({ status: res.statusCode, json: j, headers: res.headers }); });
  });
  r.on('error', reject); if (data) r.write(data); r.end();
});
before(async () => {
  process.env.FAKE_STEP_MS = '30';
  app = createApp({ codexBin: path.join(ROOT, 'tools', 'fake-codex.mjs'), dataFile: path.join(tmp, 'api', 'e.json'), usersFile: path.join(tmp, 'api', 'u.json'), roots: [ws], officeConfig: new OfficeConfig({ file: path.join(tmp, 'api', 'office.json') }) });
  await app.auth.users.add('admin', 'rahasia123'); ({ port } = await app.start({ port: 0 }));
  token = (await call('POST', '/api/auth/login', { username: 'admin', password: 'rahasia123' })).json.token;
});
after(async () => { await app.stop(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('API: hire with a folder anywhere, refuse protected ones, browse needs a login', async () => {
  const ok = await call('POST', '/api/employees', { name: 'Luar', cwd: elsewhere });
  assert.equal(ok.status, 201); assert.equal(ok.json.cwd, elsewhere);
  assert.equal((await call('POST', '/api/employees', { name: 'Root', cwd: '/' })).status, 400);
  assert.equal((await call('POST', '/api/employees', { name: 'Etc', cwd: '/etc' })).status, 400);
  assert.equal((await call('POST', '/api/employees', { name: 'Home', cwd: '~' })).status, 400);
  const fsr = await call('GET', `/api/fs?path=${encodeURIComponent(path.join(tmp, 'elsewhere'))}`);
  assert.equal(fsr.status, 200); assert.ok(fsr.json.entries.some((e) => e.name === 'proyek'));
  assert.equal((await call('GET', '/api/fs?path=relatif')).status, 400);
  const saved = token; token = ''; assert.equal((await call('GET', '/api/fs')).status, 401); token = saved;
  const info = (await call('GET', '/api/office')).json; assert.equal(info.restrictWorkspaces, false); assert.equal(info.home, os.homedir());
});

test('API: a folder deleted after hiring gives a clear error instead of a confusing spawn failure', async () => {
  const gone = dir('elsewhere', 'sementara');
  const e = (await call('POST', '/api/employees', { name: 'Hilang', cwd: gone })).json;
  fs.rmSync(gone, { recursive: true });
  const r = await call('POST', `/api/employees/${e.id}/prompt`, { prompt: 'halo' });
  assert.equal(r.status, 409); assert.match(r.json.error, /tidak ditemukan lagi/);
});
