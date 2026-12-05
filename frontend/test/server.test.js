import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createFrontendServer } from '../server.js';

let server, port;
before(async () => { server = createFrontendServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); port = server.address().port; });
after(() => new Promise((r) => server.close(r)));
const get = (path, method = 'GET') => new Promise((resolve, reject) => { const q = http.request({ host: '127.0.0.1', port, path, method }, (res) => { let s = ''; res.on('data', (c) => (s += c)); res.on('end', () => resolve({ status: res.statusCode, text: s, headers: res.headers })); }); q.on('error', reject); q.end(); });

test('serves the three pages and every module, with strict headers', async () => {
  const root = await get('/'); assert.equal(root.status, 200); assert.match(root.text, /Pilih Kantor/);
  assert.match(root.headers['content-security-policy'], /script-src|default-src 'self'/); assert.match(root.headers['content-security-policy'], /connect-src 'self' http: https:/);
  assert.equal(root.headers['x-content-type-options'], 'nosniff');
  for (const p of ['/login.html', '/office.html', '/js/main.js', '/js/select.js', '/js/city/game.js', '/js/city/world.js', '/js/city/render.js', '/js/login.js', '/js/markdown.js', '/styles.css', '/select.css', '/login.css']) assert.equal((await get(p)).status, 200, p);
  assert.match((await get('/js/main.js')).headers['content-type'], /javascript/);
  assert.equal((await get('/', 'HEAD')).text, '');
});

test('no path traversal, no writes, unknown paths are 404', async () => {
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/js/../../server.js', '/..%2fserver.js']) assert.ok([403, 404].includes((await get(p)).status), p);
  assert.match((await get('/../package.json')).text, /Not found|Forbidden/);
  assert.equal((await get('/nope.html')).status, 404);
  assert.equal((await get('/', 'POST')).status, 405);
});

test('the frontend contains no backend logic: it never needs the office key to be served', async () => {
  const all = (await get('/js/api.js')).text + (await get('/js/select.js')).text;
  assert.doesNotMatch(all, /vok_[A-Za-z0-9_-]{20,}/, 'no real key is baked into the code');
});
