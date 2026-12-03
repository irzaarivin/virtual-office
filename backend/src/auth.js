import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { httpError } from './errors.js';

const scrypt = promisify(crypto.scrypt);
const COST = { N: 16384, r: 8, p: 1 }, KEYLEN = 64;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const normalizeUsername = (u) => String(u ?? '').trim().toLowerCase();
export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

/** scrypt$N$r$p$salt$hash (base64). Async, so hashing never blocks the event loop. */
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, COST);
  return `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function verifyPassword(password, stored) {
  try {
    const [alg, N, r, p, salt, hash] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const want = Buffer.from(hash, 'base64');
    const got = await scrypt(password, Buffer.from(salt, 'base64'), want.length, { N: +N, r: +r, p: +p });
    return crypto.timingSafeEqual(got, want);
  } catch { return false; }
}

/** Accounts live in a JSON file (0600). It is re-read on every call, so `npm run user -- add …` works while the server runs. */
export class UserStore {
  constructor(file) { this.file = file; }
  #read() { try { const j = JSON.parse(fs.readFileSync(this.file, 'utf8')); return Array.isArray(j.users) ? j.users : []; } catch { return []; } }
  #write(users) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, users }, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
  list() { return this.#read().map((u) => u.username); }
  count() { return this.#read().length; }
  get(username) { const n = normalizeUsername(username); return this.#read().find((u) => u.username === n); }
  static validate(username, password) {
    if (!USERNAME_RE.test(username)) throw new Error('ID pengguna: 3-32 karakter, hanya huruf kecil, angka, titik, minus, garis bawah');
    if (typeof password !== 'string' || password.length < 8) throw new Error('Kata sandi minimal 8 karakter');
    if (password.length > 200) throw new Error('Kata sandi terlalu panjang');
  }
  async add(username, password) {
    const name = normalizeUsername(username);
    UserStore.validate(name, password);
    if (this.get(name)) throw new Error(`Pengguna "${name}" sudah ada`);
    const users = this.#read();
    users.push({ username: name, hash: await hashPassword(password), createdAt: new Date().toISOString() });
    this.#write(users);
    return name;
  }
  async setPassword(username, password) {
    const name = normalizeUsername(username);
    UserStore.validate(name, password);
    const users = this.#read(), u = users.find((x) => x.username === name);
    if (!u) throw new Error(`Pengguna "${name}" tidak ada`);
    u.hash = await hashPassword(password);
    this.#write(users);
  }
  remove(username) {
    const name = normalizeUsername(username), users = this.#read();
    if (!users.some((u) => u.username === name)) throw new Error(`Pengguna "${name}" tidak ada`);
    this.#write(users.filter((u) => u.username !== name));
  }
}

/** Server-side sessions keyed by the SHA-256 of the cookie token (a leaked memory dump is not a usable cookie). */
export class Sessions {
  #m = new Map();
  constructor({ idleMs = 8 * 3600e3, absoluteMs = 24 * 3600e3, max = 1000 } = {}) {
    Object.assign(this, { idleMs, absoluteMs, max });
    setInterval(() => this.sweep(), 10 * 60e3).unref();
  }
  create(username) {
    if (this.#m.size >= this.max) this.sweep();
    if (this.#m.size >= this.max) this.#m.delete(this.#m.keys().next().value); // drop the oldest
    const token = crypto.randomBytes(32).toString('base64url'), now = Date.now();
    this.#m.set(sha(token), { username, created: now, seen: now });
    return token;
  }
  #live(s, now) { return s && now - s.seen <= this.idleMs && now - s.created <= this.absoluteMs; }
  /** Sliding idle timeout: every authenticated request counts as activity. */
  get(token) {
    const key = sha(token), s = this.#m.get(key), now = Date.now();
    if (!this.#live(s, now)) { this.#m.delete(key); return null; }
    s.seen = now;
    return { username: s.username, key };
  }
  /** Validity check that does NOT extend the session (used by long-lived SSE streams). */
  peek(token) { return this.#live(this.#m.get(sha(token)), Date.now()); }
  destroy(token) { const key = sha(token); this.#m.delete(key); return key; }
  destroyUser(username) { for (const [k, s] of this.#m) if (s.username === username) this.#m.delete(k); }
  sweep() { const now = Date.now(); for (const [k, s] of this.#m) if (!this.#live(s, now)) this.#m.delete(k); }
}

/** After `max` failures within `windowMs`, the key is locked for `lockMs`. Used per IP and per username. */
export class LoginLimiter {
  #m = new Map();
  constructor({ max = 5, windowMs = 15 * 60e3, lockMs = 5 * 60e3 } = {}) { Object.assign(this, { max, windowMs, lockMs }); }
  /** Seconds left of a lock, or 0. */
  check(key) { const r = this.#m.get(key), now = Date.now(); return r && r.lockedUntil > now ? Math.ceil((r.lockedUntil - now) / 1000) : 0; }
  fail(key) {
    const now = Date.now();
    let r = this.#m.get(key);
    if (!r || now - r.first > this.windowMs) r = { n: 0, first: now, lockedUntil: 0 };
    if (++r.n >= this.max) { r.lockedUntil = now + this.lockMs; r.n = 0; r.first = now; }
    this.#m.set(key, r);
  }
  reset(key) { this.#m.delete(key); }
}

let dummy; // verified against when the username is unknown, so response time does not reveal which IDs exist
const dummyHash = () => (dummy ??= hashPassword('tidak-ada-pengguna-ini'));

export class Auth {
  constructor({ users, sessions = new Sessions(), limiter = new LoginLimiter() }) { Object.assign(this, { users, sessions, limiter }); }
  setupRequired() { return this.users.count() === 0; }

  /** Session token from `Authorization: Bearer <token>` (no cookies: the frontend lives on another origin). */
  tokenOf(req) { const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || ''); return m ? m[1] : null; }
  session(req) { const t = this.tokenOf(req); return t ? this.sessions.get(t) : null; }
  logout(req) { const t = this.tokenOf(req); return t ? this.sessions.destroy(t) : null; }

  async login(rawUser, password, ip) {
    const username = normalizeUsername(rawUser);
    if (typeof password !== 'string' || !username || password.length > 200) throw httpError(400, 'ID dan kata sandi wajib diisi');
    const keys = ['ip:' + ip, 'user:' + username];
    const wait = Math.max(...keys.map((k) => this.limiter.check(k)));
    if (wait) throw httpError(429, 'Terlalu banyak percobaan. Silakan tunggu.', { retryAfter: wait });
    const user = this.users.get(username);
    const ok = await verifyPassword(password, user?.hash ?? await dummyHash());
    if (!user || !ok) {
      keys.forEach((k) => this.limiter.fail(k));
      const retryAfter = Math.max(...keys.map((k) => this.limiter.check(k)));
      throw httpError(401, 'ID atau kata sandi tidak cocok', { code: 'bad_credentials', ...(retryAfter ? { retryAfter } : {}) });
    }
    keys.forEach((k) => this.limiter.reset(k));
    return { token: this.sessions.create(user.username), username: user.username };
  }
}
