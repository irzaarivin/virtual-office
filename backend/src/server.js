import path from 'node:path';
import crypto from 'node:crypto';
import { createApp, ROOT, DEFAULT_ORIGINS } from './app.js';

// Entry point of the BACKEND (API only). The frontend is a separate app: see ../frontend.
//   npm start            real Codex CLI        npm run demo   fake Codex + a throw-away demo account
const fake = process.argv.includes('--fake');
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT) || 3000;
const list = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);

const app = createApp({
  codexBin: fake ? path.join(ROOT, 'tools', 'fake-codex.mjs') : process.env.CODEX_BIN || 'codex',
  allowedHosts: list(process.env.ALLOWED_HOSTS),
  allowedOrigins: process.env.ALLOWED_ORIGINS ? list(process.env.ALLOWED_ORIGINS) : DEFAULT_ORIGINS,
  roots: process.env.WORKSPACE_ROOTS ? process.env.WORKSPACE_ROOTS.split(path.delimiter).filter(Boolean) : undefined,
  dataFile: process.env.DATA_FILE || undefined,
  usersFile: process.env.USERS_FILE || undefined,
  capacity: Math.min(6, Number(process.env.MAX_EMPLOYEES) || 6), // the office has 6 desks
  allowFullAccess: process.env.ALLOW_FULL_ACCESS === '1',
  restrictWorkspaces: process.env.RESTRICT_WORKSPACES === '1',
});

if (fake && app.auth.users.count() === 0) { // demo only: random one-off password, printed once
  const pw = crypto.randomBytes(9).toString('base64url');
  await app.auth.users.add('demo', pw);
  console.log(`Akun demo dibuat → ID: demo   Kata sandi: ${pw}`);
}
const info = await app.start({ host, port });
const url = process.env.PUBLIC_URL || `http://${host === '0.0.0.0' || host === '::' ? 'localhost' : host}:${info.port}`;
const pair = Buffer.from(JSON.stringify({ name: app.officeConfig.name, url, key: app.officeConfig.key })).toString('base64url');
console.log(`Virtual Office BACKEND: ${url}  (codex: ${info.codex ?? 'not found'}${fake ? ', FAKE demo mode' : ''})`);
console.log(`  Nama kantor : ${app.officeConfig.name}\n  Kunci kantor: ${app.officeConfig.key}   (rahasia: dipakai frontend untuk menyambung)`);
console.log(`  Sambungkan  : ${process.env.FRONTEND_URL || 'http://localhost:8080'}/#connect=${pair}`);
if (app.auth.users.count() === 0) console.warn('! Belum ada akun. Buat dengan: npm run user -- add <id>');
if (!info.codex) console.warn('! Codex CLI not found: employees cannot be added. Install it, set CODEX_BIN, or run `npm run demo`.');
if (!['127.0.0.1', 'localhost', '::1'].includes(host)) console.warn('! HOST bukan loopback: pasang HTTPS di depan server ini dan set ALLOWED_HOSTS dan ALLOWED_ORIGINS.');

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await app.stop(); process.exit(0); });
