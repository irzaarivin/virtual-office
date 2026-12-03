import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl, cleanOffice, parseConnectLink, OfficeStore } from '../public/js/offices.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; };
const b64url = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

test('URLs are normalised: scheme added, trailing slash/query/hash dropped, only http(s)', () => {
  assert.equal(normalizeUrl('localhost:3000'), 'http://localhost:3000');
  assert.equal(normalizeUrl(' https://kantor.contoh.com/ '), 'https://kantor.contoh.com');
  assert.equal(normalizeUrl('http://x.dev/api/v1/?a=1#b'), 'http://x.dev/api/v1');
  for (const bad of ['', 'ftp://x', 'javascript:alert(1)', 'http://', 'file:///etc/passwd']) assert.throws(() => normalizeUrl(bad), Error, bad);
});

test('office validation', () => {
  assert.deepEqual(cleanOffice({ name: '  Kantor   A ', url: 'x.dev', key: ' vok_12345678 ' }), { name: 'Kantor A', url: 'http://x.dev', key: 'vok_12345678' });
  assert.throws(() => cleanOffice({ name: '', url: 'x.dev', key: 'vok_12345678' }), /Nama/);
  assert.throws(() => cleanOffice({ name: 'A'.repeat(41), url: 'x.dev', key: 'vok_12345678' }), /Nama/);
  assert.throws(() => cleanOffice({ name: 'A', url: 'x.dev', key: 'pendek' }), /Kunci/);
});

test('the backend\'s "Sambungkan" link is parsed (incl. non-ASCII names) and bad ones are ignored', () => {
  const o = { name: 'Kantor Ünï 東京', url: 'http://localhost:3000', key: 'vok_abcdefgh' };
  assert.deepEqual(parseConnectLink('#connect=' + b64url(o)), o);
  for (const bad of ['', '#connect=', '#connect=!!!', '#other=1', '#connect=' + b64url({ name: 'x' }), '#connect=' + b64url({ name: 'x', url: 'javascript:alert(1)', key: 'vok_abcdefgh' })]) assert.equal(parseConnectLink(bad), null, bad);
});

test('office store: add / list / duplicate URL / update / remove', () => {
  const s = new OfficeStore({ local: mem(), session: mem() });
  const a = s.add({ name: 'A', url: 'http://a.dev:3000', key: 'vok_aaaaaaaa' }), b = s.add({ name: 'B', url: 'http://b.dev:3000', key: 'vok_bbbbbbbb' });
  assert.match(a.id, /^[0-9a-f]{8}$/); assert.notEqual(a.id, b.id);
  assert.deepEqual(s.list().map((o) => o.name), ['A', 'B']);
  assert.throws(() => s.add({ name: 'C', url: 'a.dev:3000', key: 'vok_cccccccc' }), /sudah ada/);
  assert.equal(s.update(a.id, { name: 'A2', url: 'http://a.dev:3000', key: 'vok_aaaaaaaa' }).name, 'A2');
  assert.throws(() => s.update(a.id, { name: 'A', url: 'http://b.dev:3000', key: 'vok_aaaaaaaa' }), /URL ini/);
  assert.throws(() => s.update('nope', { name: 'A', url: 'http://z.dev', key: 'vok_aaaaaaaa' }), /tidak ditemukan/);
  s.remove(a.id); assert.deepEqual(s.list().map((o) => o.name), ['B']); assert.equal(s.get(a.id), null);
});

test('sessions are per office, per tab; changing URL or key invalidates them; removing wipes them', () => {
  const s = new OfficeStore({ local: mem(), session: mem() });
  const a = s.add({ name: 'A', url: 'http://a.dev', key: 'vok_aaaaaaaa' }), b = s.add({ name: 'B', url: 'http://b.dev', key: 'vok_bbbbbbbb' });
  s.setSession(a.id, { token: 't-a', username: 'demo' }); s.setSession(b.id, { token: 't-b', username: 'admin' });
  assert.deepEqual(s.getSession(a.id), { token: 't-a', username: 'demo' }); assert.equal(s.getSession(b.id).token, 't-b');
  s.update(a.id, { name: 'A renamed', url: 'http://a.dev', key: 'vok_aaaaaaaa' }); assert.ok(s.getSession(a.id), 'rename keeps the session');
  s.update(a.id, { name: 'A', url: 'http://a.dev', key: 'vok_ganti1234' }); assert.equal(s.getSession(a.id), null, 'new key = new session');
  s.remove(b.id); assert.equal(s.getSession(b.id), null);
});

test('corrupted storage never throws', () => {
  const local = mem(), session = mem(), s = new OfficeStore({ local, session });
  local.setItem('vo.offices', '{not json'); assert.deepEqual(s.list(), []);
  local.setItem('vo.offices', JSON.stringify([{ id: 'x' }, null, 5, { id: 'ok', name: 'N', url: 'http://u', key: 'vok_12345678' }])); assert.deepEqual(s.list().map((o) => o.id), ['ok']);
  session.setItem('vo.session.ok', 'garbage'); assert.equal(s.getSession('ok'), null);
});
