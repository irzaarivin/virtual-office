import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const generateKey = () => 'vok_' + crypto.randomBytes(24).toString('base64url');
const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();

/**
 * This backend's identity ("kantor"): a display name and the AUTH KEY that every frontend must present before it may
 * even try to log in. Created on first start (data/office.json, 0600) unless OFFICE_KEY / OFFICE_NAME override it.
 * The file is re-read when it changes, so `npm run office -- rotate` takes effect without a restart.
 */
export class OfficeConfig {
  #cache = null;
  #mtime = 0;
  constructor({ file, env = process.env }) {
    Object.assign(this, { file, env });
    if (!env.OFFICE_KEY && !fs.existsSync(file)) this.#write({ name: env.OFFICE_NAME || `Kantor ${os.hostname()}`.slice(0, 40), key: generateKey() });
  }
  #write(obj) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    this.#mtime = 0;
  }
  #load() {
    try {
      const m = fs.statSync(this.file).mtimeMs;
      if (!this.#cache || m !== this.#mtime) { this.#cache = JSON.parse(fs.readFileSync(this.file, 'utf8')); this.#mtime = m; }
    } catch { this.#cache ??= {}; }
    return this.#cache;
  }
  get name() { return this.env.OFFICE_NAME || this.#load().name || 'Kantor'; }
  get key() { return this.env.OFFICE_KEY || this.#load().key || ''; }
  /** Constant-time comparison (both sides hashed first, so length does not leak). */
  matches(candidate) { return !!this.key && typeof candidate === 'string' && crypto.timingSafeEqual(digest(candidate), digest(this.key)); }
  rotate() { const key = generateKey(); this.#write({ name: this.#load().name || this.name, key }); return key; }
  rename(name) { this.#write({ name: String(name).trim().slice(0, 40) || 'Kantor', key: this.#load().key || generateKey() }); }
}
