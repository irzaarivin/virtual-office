#!/usr/bin/env node
// Demo helper: runs BOTH apps as separate processes (backend with fake Codex on :3000, frontend on :8080).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const procs = [
  ['backend ', [path.join(root, 'backend', 'src', 'server.js'), '--fake'], path.join(root, 'backend')],
  ['frontend', [path.join(root, 'frontend', 'server.js')], path.join(root, 'frontend')],
].map(([name, args, cwd]) => {
  const p = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [p.stdout, p.stderr]) createInterface({ input: s }).on('line', (l) => console.log(`[${name}] ${l}`));
  p.on('exit', (c) => { console.log(`[${name}] berhenti (${c})`); stop(); });
  return p;
});
function stop() { procs.forEach((p) => p.kill('SIGTERM')); setTimeout(() => process.exit(0), 300); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
