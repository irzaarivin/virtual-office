import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Hub } from './hub.js';
import { CodexRunner } from './codex-runner.js';
import { Office } from './office.js';
import { EmployeeStore } from './employee-store.js';
import { prepareRoots, createWorkspacePolicy } from './workspaces.js';
import { httpError } from './errors.js';
import { Auth, UserStore, Sessions, LoginLimiter } from './auth.js';
import { OfficeConfig } from './office-config.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_ORIGINS = ['http://localhost:8080', 'http://127.0.0.1:8080']; // where the bundled frontend runs
const BASE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' };

/**
 * The backend ("kantor"): API only, no pages. Layers: Hub (state) <- CodexRunner (sessions) <- Office (employees),
 * with HTTP/SSE on top. A frontend must present the office KEY on every request and then log in (Bearer session).
 * Nothing listens until start(), so tests can run it on port 0.
 */
export function createApp({
  codexBin = 'codex', allowedHosts = [], allowedOrigins = DEFAULT_ORIGINS, runnerOptions = {},
  dataFile = path.join(ROOT, 'data', 'employees.json'), roots = [path.join(ROOT, 'workspaces')], capacity = 6, allowFullAccess = false, restrictWorkspaces = false,
  usersFile = path.join(ROOT, 'data', 'users.json'), officeConfig = new OfficeConfig({ file: path.join(ROOT, 'data', 'office.json') }),
  sessionOptions = {}, limiterOptions = {}, keyLimiterOptions = { max: 10, lockMs: 5 * 60e3 },
} = {}) {
  const hub = new Hub();
  const runner = new CodexRunner(hub, { bin: codexBin, ...runnerOptions });
  const realRoots = prepareRoots(roots);
  const workspaces = createWorkspacePolicy({ roots: realRoots, restrict: restrictWorkspaces, protectedPaths: [dataFile, usersFile], appRoot: ROOT });
  const office = new Office({ hub, runner, store: new EmployeeStore(dataFile), workspaces, capacity, allowFullAccess });
  const auth = new Auth({ users: new UserStore(usersFile), sessions: new Sessions(sessionOptions), limiter: new LoginLimiter(limiterOptions) });
  const keyLimiter = new LoginLimiter(keyLimiterOptions);
  const streams = new Map(); // session key -> open SSE responses, closed on logout
  const hosts = new Set(['localhost', '127.0.0.1', '[::1]', ...allowedHosts]); // Host allowlist: DNS-rebinding protection
  const originOk = (o) => allowedOrigins.includes('*') || allowedOrigins.includes(o);

  const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json', ...BASE, ...res.cors }); res.end(JSON.stringify(obj)); };

  /** Every API call must carry the office key. Failures are rate limited per IP so the key cannot be guessed. */
  function checkKey(req) {
    const ip = 'key:' + req.socket.remoteAddress, wait = keyLimiter.check(ip);
    if (wait) throw httpError(429, 'Terlalu banyak percobaan kunci. Silakan tunggu.', { code: 'locked', retryAfter: wait });
    if (!officeConfig.matches(req.headers['x-office-key'])) { keyLimiter.fail(ip); throw httpError(401, 'Kunci kantor tidak valid', { code: 'bad_key' }); }
    keyLimiter.reset(ip);
  }

  async function readBody(req) {
    if (!(req.headers['content-type'] || '').includes('application/json')) throw httpError(415, 'Content-Type must be application/json');
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > 65536) throw httpError(413, 'Body too large'); chunks.push(c); }
    try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw httpError(400, 'Invalid JSON'); }
  }

  function sse(req, res, sess) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no', 'x-content-type-options': 'nosniff', ...res.cors });
    const send = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
    send('snapshot', { capacity, codex: office.codex, employees: hub.list() }); // late joiners / reconnects get the full state first
    const onChange = ({ type, ...payload }) => send(type, payload);
    hub.on('change', onChange);
    const token = auth.tokenOf(req);
    const ping = setInterval(() => { if (!auth.sessions.peek(token)) res.end(); else res.write(': ping\n\n'); }, 15000); // expired session ends the stream
    if (!streams.has(sess.key)) streams.set(sess.key, new Set());
    streams.get(sess.key).add(res);
    req.on('close', () => { hub.off('change', onChange); clearInterval(ping); streams.get(sess.key)?.delete(res); });
  }

  const ACTIONS = {
    prompt: (id, body) => office.prompt(id, body.prompt),
    stop: (id) => ({ stopped: office.stop(id) }),
    'new-session': (id) => office.newSession(id),
    leave: (id) => office.leave(id),
    recall: (id) => office.recall(id),
  };

  async function authRoutes(req, res, p) {
    if (req.method === 'GET' && p === '/api/auth/status') {
      const sess = auth.session(req);
      return json(res, 200, { name: officeConfig.name, authenticated: !!sess, username: sess?.username ?? null, setupRequired: auth.setupRequired() });
    }
    if (req.method === 'POST' && p === '/api/auth/login') {
      const body = await readBody(req);
      const { token, username } = await auth.login(body.username, body.password, req.socket.remoteAddress);
      return json(res, 200, { ok: true, username, token });
    }
    if (req.method === 'POST' && p === '/api/auth/logout') {
      const key = auth.logout(req);
      for (const r of streams.get(key) ?? []) r.end();
      streams.delete(key);
      return json(res, 200, { ok: true });
    }
    throw httpError(404, 'Not found');
  }

  const server = http.createServer(async (req, res) => {
    try {
      const origin = req.headers.origin;
      res.cors = origin && originOk(origin) ? { 'access-control-allow-origin': origin, vary: 'Origin' } : {};
      if (!hosts.has((req.headers.host || '').replace(/:\d+$/, ''))) throw httpError(403, 'Host not allowed');
      const url = new URL(req.url, 'http://localhost');
      const p = url.pathname;

      if (req.method === 'OPTIONS') { // CORS preflight: no key needed (browsers never attach custom headers to it)
        if (!origin || !originOk(origin)) throw httpError(403, 'Origin tidak diizinkan', { code: 'bad_origin' });
        res.writeHead(204, { ...res.cors, 'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS', 'access-control-allow-headers': 'content-type, authorization, x-office-key', 'access-control-max-age': '600', ...BASE });
        return res.end();
      }
      if (p === '/api/health') return json(res, 200, { ok: true, service: 'virtual-office' }); // lets a frontend tell "server down" from "wrong key"
      if (!p.startsWith('/api/')) throw httpError(404, 'Ini backend Virtual Office (API saja). Buka aplikasi frontend dan tambahkan kantor ini.');
      if (origin && !originOk(origin)) throw httpError(403, 'Origin tidak diizinkan', { code: 'bad_origin' });
      checkKey(req);
      if (p.startsWith('/api/auth/')) return await authRoutes(req, res, p);

      const sess = auth.session(req);
      if (!sess) throw httpError(401, 'Belum login', { code: 'no_session' });
      const m = p.match(/^\/api\/employees\/([\w-]+)(?:\/([\w-]+))?$/);

      if (req.method === 'GET') {
        if (p === '/api/office') return json(res, 200, { name: officeConfig.name, capacity, codex: office.codex, roots: realRoots, restrictWorkspaces, home: workspaces.home, user: sess.username });
        if (p === '/api/workspaces') return json(res, 200, { roots: realRoots, folders: workspaces.listFolders(), home: workspaces.home, restrict: restrictWorkspaces });
        if (p === '/api/fs') return json(res, 200, workspaces.browse(url.searchParams.get('path')));
        if (p === '/api/employees') return json(res, 200, hub.list());
        if (p === '/api/events') return sse(req, res, sess);
        if (m && !m[2]) { if (!hub.get(m[1])) throw httpError(404, 'Karyawan tidak ditemukan'); return json(res, 200, hub.detail(m[1])); }
      } else if (req.method === 'POST') {
        if (p === '/api/employees') return json(res, 201, office.add(await readBody(req)));
        if (m && ACTIONS[m[2]]) { const body = await readBody(req); return json(res, 200, { ok: true, ...(ACTIONS[m[2]](m[1], body) ?? {}) }); }
      } else if (req.method === 'DELETE' && m && !m[2]) {
        office.remove(m[1]);
        return json(res, 200, { ok: true });
      }
      throw httpError(404, 'Not found');
    } catch (e) {
      if (res.headersSent) return res.end();
      json(res, e.status || 500, { error: e.status ? e.message : 'Internal error', ...(e.extra || {}) });
      if (!e.status) console.error(e);
    }
  });

  return {
    server, hub, runner, office, auth, officeConfig,
    async start({ host = '127.0.0.1', port = 3000 } = {}) {
      office.codex = await runner.probe();
      office.init();
      await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve); });
      return { host, port: server.address().port, codex: office.codex };
    },
    async stop() {
      runner.stopAll();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
