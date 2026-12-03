#!/usr/bin/env node
// Manage office accounts:  npm run user -- add|passwd|remove|list [id] [--password-stdin]
import path from 'node:path';
import { UserStore } from '../src/auth.js';
import { ROOT } from '../src/app.js';

const store = new UserStore(process.env.USERS_FILE || path.join(ROOT, 'data', 'users.json'));
const [cmd, id] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const piped = process.argv.includes('--password-stdin') || !process.stdin.isTTY;

function readSecret(label) {
  return new Promise((resolve) => {
    if (piped) { let buf = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', (d) => (buf += d)); process.stdin.on('end', () => resolve(buf.split(/\r?\n/)[0])); return; }
    process.stdout.write(label);
    const stdin = process.stdin; let s = '';
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    const onData = (chunk) => {
      for (const c of chunk) {
        if (c === '\r' || c === '\n' || c === '\u0004') { stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData); process.stdout.write('\n'); return resolve(s); }
        if (c === '\u0003') { process.stdout.write('\n'); process.exit(130); }
        if (c === '\u007f' || c === '\b') s = s.slice(0, -1); else s += c; // input is never echoed
      }
    };
    stdin.on('data', onData);
  });
}
async function newPassword() {
  const a = await readSecret('Kata sandi (min. 8 karakter): ');
  if (!piped && a !== await readSecret('Ulangi kata sandi: ')) throw new Error('Kata sandi tidak sama');
  return a;
}

try {
  if (cmd === 'list') { const l = store.list(); console.log(l.length ? l.join('\n') : '(belum ada akun)'); }
  else if (cmd === 'add' && id) { console.log(`Akun "${await store.add(id, await newPassword())}" dibuat.`); }
  else if (cmd === 'passwd' && id) { await store.setPassword(id, await newPassword()); console.log('Kata sandi diganti. Sesi yang sedang aktif berakhir saat server dimulai ulang atau kedaluwarsa.'); }
  else if (cmd === 'remove' && id) { store.remove(id); console.log(`Akun "${id}" dihapus.`); }
  else { console.log('Pemakaian: npm run user -- <add|passwd|remove> <id>   |   npm run user -- list\n  --password-stdin  baca kata sandi dari stdin (untuk skrip)'); process.exitCode = 1; }
} catch (e) { console.error('Gagal: ' + e.message); process.exitCode = 1; }
