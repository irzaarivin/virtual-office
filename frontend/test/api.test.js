import test from 'node:test';
import assert from 'node:assert/strict';
import { createApi, probeOffice, ApiError } from '../public/js/api.js';
import { createSseParser, streamEvents } from '../public/js/sse.js';

const office = { id: 'o1', name: 'Kantor A', url: 'http://a.dev:3000', key: 'vok_secretkey' };
const reply = (status, body) => ({ ok: status < 400, status, statusText: 'x', json: async () => body });

test('every request carries the office key; the session token and JSON headers only when relevant', async () => {
  const calls = [];
  const api = createApi({ office, getToken: () => 'tok123', fetchImpl: async (url, init) => { calls.push([url, init]); return reply(200, { ok: 1 }); } });
  await api.request('GET', '/employees');
  await api.request('POST', '/employees', { name: 'x' });
  const [[u1, i1], [, i2]] = calls;
  assert.equal(u1, 'http://a.dev:3000/api/employees');
  assert.deepEqual(i1.headers, { 'x-office-key': 'vok_secretkey', authorization: 'Bearer tok123' });
  assert.equal(i2.headers['content-type'], 'application/json'); assert.equal(i2.body, '{"name":"x"}');
  const anon = createApi({ office, fetchImpl: async (u, i) => { calls.push([u, i]); return reply(200, {}); } });
  await anon.request('GET', '/auth/status');
  assert.equal(calls.at(-1)[1].headers.authorization, undefined);
});

test('errors carry status and the backend\'s code; network failures say how to fix them', async () => {
  const api = createApi({ office, fetchImpl: async () => reply(401, { error: 'Kunci kantor tidak valid', code: 'bad_key' }) });
  await assert.rejects(api.request('GET', '/x'), (e) => e instanceof ApiError && e.status === 401 && e.code === 'bad_key' && /Kunci/.test(e.message));
  const down = createApi({ office, fetchImpl: async () => { throw new TypeError('fetch failed'); } });
  await assert.rejects(down.request('GET', '/x'), (e) => e.code === 'unreachable' && /Kantor A/.test(e.message) && /ALLOWED_ORIGINS/.test(e.message));
  const aborted = createApi({ office, fetchImpl: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } });
  await assert.rejects(aborted.request('GET', '/x'), (e) => e.name === 'AbortError');
});

test('probeOffice tells the five situations apart', async () => {
  const route = (map) => async (url) => { const k = Object.keys(map).find((p) => url.endsWith(p)); const v = map[k]; if (v instanceof Error) throw v; return reply(...v); };
  const ok = [200, { ok: true }];
  assert.deepEqual(await probeOffice(office, route({ '/health': ok, '/auth/status': [200, { name: 'Jakarta', authenticated: false, setupRequired: false }] })), { state: 'online', name: 'Jakarta', setupRequired: false, authenticated: false });
  assert.equal((await probeOffice(office, route({ '/health': ok, '/auth/status': [401, { error: 'x', code: 'bad_key' }] }))).state, 'bad_key');
  assert.equal((await probeOffice(office, route({ '/health': ok, '/auth/status': [403, { error: 'x', code: 'bad_origin' }] }))).state, 'origin');
  assert.equal((await probeOffice(office, route({ '/health': ok, '/auth/status': [429, { error: 'x', code: 'locked' }] }))).state, 'locked');
  assert.equal((await probeOffice(office, route({ '/health': new TypeError('down') }))).state, 'unreachable');
});

test('SSE parser: split chunks, CRLF, comments, multi-line data, default type', () => {
  const got = []; const feed = createSseParser((e) => got.push(e));
  feed('event: status\nda'); feed('ta: {"a":1}\n\n: ping\n\nevent: x\r\ndata: l1\r\ndata: l2\r\n\r\ndata: plain\n\n');
  feed('event: partial\ndata: never finished');
  assert.deepEqual(got, [{ type: 'status', data: '{"a":1}' }, { type: 'x', data: 'l1\nl2' }, { type: 'message', data: 'plain' }]);
});

const stream = (chunks) => ({ body: new ReadableStream({ start(c) { const enc = new TextEncoder(); chunks.forEach((x) => c.enqueue(enc.encode(x))); c.close(); } }) });

test('streamEvents: delivers events, reconnects after the stream ends, stops on stop()', async () => {
  const events = [], states = []; let opens = 0;
  const stop = streamEvents({ backoff: [10], onState: (s) => states.push(s), onEvent: (e) => events.push(e.type),
    open: async () => { opens++; return stream([`event: snapshot\ndata: {}\n\n`, `event: status\ndata: {}\n\n`]); } });
  await new Promise((r) => setTimeout(r, 120)); stop();
  assert.ok(opens >= 2, 'reconnected'); assert.deepEqual(events.slice(0, 2), ['snapshot', 'status']);
  assert.ok(states.includes('live') && states.includes('reconnecting'));
  const n = opens; await new Promise((r) => setTimeout(r, 60)); assert.equal(opens, n, 'no reconnects after stop');
});

test('streamEvents: 401/403 are fatal (no retry loop); network errors are retried', async () => {
  let fatal = null, opens = 0;
  streamEvents({ backoff: [10], onFatal: (e) => { fatal = e; }, open: async () => { opens++; throw new ApiError('no', { status: 401, code: 'no_session' }); } });
  await new Promise((r) => setTimeout(r, 80)); assert.equal(opens, 1); assert.equal(fatal.code, 'no_session');
  let tries = 0;
  const stop = streamEvents({ backoff: [10], open: async () => { tries++; throw new ApiError('x', { code: 'unreachable' }); } });
  await new Promise((r) => setTimeout(r, 100)); stop(); assert.ok(tries >= 3);
});
