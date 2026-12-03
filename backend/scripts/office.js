#!/usr/bin/env node
// Identity of this office:  npm run office -- show | rotate | rename <nama>
import path from 'node:path';
import { OfficeConfig } from '../src/office-config.js';
import { ROOT } from '../src/app.js';

const cfg = new OfficeConfig({ file: process.env.OFFICE_FILE || path.join(ROOT, 'data', 'office.json') });
const [cmd, ...rest] = process.argv.slice(2);
const url = process.env.PUBLIC_URL || 'http://localhost:3000';
const link = () => `${process.env.FRONTEND_URL || 'http://localhost:8080'}/#connect=${Buffer.from(JSON.stringify({ name: cfg.name, url, key: cfg.key })).toString('base64url')}`;
if (cmd === 'show') console.log(`Nama : ${cfg.name}\nKunci: ${cfg.key}\nTaut sambung: ${link()}`);
else if (cmd === 'rotate') { cfg.rotate(); console.log(`Kunci baru: ${cfg.key}\nFrontend yang memakai kunci lama harus diperbarui (menu Ubah pada kantor).`); }
else if (cmd === 'rename' && rest.length) { cfg.rename(rest.join(' ')); console.log(`Nama kantor: ${cfg.name}`); }
else { console.log('Pemakaian: npm run office -- show | rotate | rename <nama>'); process.exitCode = 1; }
