import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { httpError } from './errors.js';

const inside = (p, root) => p === root || p.startsWith(root.endsWith(path.sep) ? root : root + path.sep);
const canon = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const both = (list) => [...new Set(list.filter(Boolean).flatMap((p) => [path.resolve(p), canon(p)]))];
const isHome = (s) => s === '~' || /^~[\\/]/.test(s);

/** Creates (if needed) and canonicalises the default workspace roots. */
export const prepareRoots = (roots) => roots.map((r) => { fs.mkdirSync(r, { recursive: true }); return fs.realpathSync(r); });

/**
 * Where may an employee work? By default ANYWHERE on this machine, except places where handing Codex
 * read/write access would be reckless: a filesystem root, system directories, secrets (~/.ssh, ~/.aws, ...), and the
 * application itself (it stores account hashes). A folder that CONTAINS one of those is refused too (e.g. your home
 * directory). `restrict: true` brings back the old rule: only inside `roots`.
 */
export function createWorkspacePolicy({ roots, restrict = false, protectedPaths = [], appRoot = null, home = os.homedir() }) {
  const protectedFiles = both(protectedPaths);
  const app = both([appRoot]);
  const tree = process.platform === 'win32'
    ? [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
    : ['/etc', '/bin', '/sbin', '/usr', '/lib', '/lib64', '/boot', '/dev', '/proc', '/sys'];
  const denied = both([...tree, ...['.ssh', '.aws', '.gnupg', '.kube'].map((d) => path.join(home, d))]);

  /** null when the directory (already canonical) may be used, otherwise the reason in Indonesian. */
  function blockReason(dir) {
    if (restrict && !roots.some((r) => inside(dir, r))) return `Folder harus berada di dalam: ${roots.join(', ')}`;
    if (path.parse(dir).root === dir) return 'Folder root sistem tidak boleh dipakai.';
    if (protectedFiles.some((p) => inside(p, dir))) return 'Folder ini berisi data aplikasi (akun dan sesi) sehingga tidak boleh dipakai.';
    if (app.some((a) => inside(dir, a)) && !roots.some((r) => inside(dir, r))) return 'Folder di dalam folder aplikasi ini tidak boleh dipakai.';
    if (denied.some((d) => inside(dir, d) || inside(d, dir))) return 'Folder sistem, atau yang berisi rahasia (mis. ~/.ssh), tidak boleh dipakai.';
    return null;
  }

  /** User input -> canonical directory. `~`, absolute paths and (new) relative names are accepted. */
  function resolve(input) {
    const raw = String(input ?? '').trim();
    if (!raw || raw.length > 400 || raw.includes('\0')) throw httpError(400, 'Folder kerja wajib diisi');
    let candidate;
    if (isHome(raw)) candidate = path.join(home, raw.slice(1));
    else if (path.isAbsolute(raw)) candidate = path.resolve(raw);
    else { // a bare name: created under the first root
      candidate = path.resolve(roots[0], raw);
      if (!inside(candidate, roots[0])) throw httpError(400, `Nama folder baru harus berada di dalam ${roots[0]}. Untuk folder lain tulis path lengkapnya.`);
      if (!fs.existsSync(candidate)) fs.mkdirSync(candidate, { recursive: true });
    }
    if (!fs.existsSync(candidate)) throw httpError(400, `Folder tidak ditemukan: ${candidate}`);
    const dir = fs.realpathSync(candidate); // follow symlinks BEFORE judging the location
    if (!fs.statSync(dir).isDirectory()) throw httpError(400, 'Itu bukan folder');
    const why = blockReason(dir);
    if (why) throw httpError(400, why);
    return dir;
  }

  /** Directory listing for the folder picker (sub-folders only). */
  function browse(input) {
    const raw = String(input ?? '').trim();
    const start = !raw ? (restrict ? roots[0] : home) : isHome(raw) ? path.join(home, raw.slice(1)) : raw;
    if (!path.isAbsolute(start)) throw httpError(400, 'Path harus lengkap (absolut)');
    let dir;
    try { dir = fs.realpathSync(start); } catch { throw httpError(400, 'Folder tidak ditemukan'); }
    if (restrict && !roots.some((r) => inside(dir, r))) throw httpError(403, 'Di luar folder yang diizinkan');
    let items;
    try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { throw httpError(403, 'Folder ini tidak bisa dibaca'); }
    const entries = [];
    for (const d of items) {
      const full = path.join(dir, d.name);
      let isDir = d.isDirectory();
      if (!isDir && d.isSymbolicLink()) { try { isDir = fs.statSync(full).isDirectory(); } catch { /* dangling link */ } }
      if (isDir) entries.push({ name: d.name, path: full, hidden: d.name.startsWith('.') });
    }
    entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    const up = path.dirname(dir);
    const parent = up !== dir && (!restrict || roots.some((r) => inside(up, r))) ? up : null;
    const why = blockReason(dir);
    return { path: dir, parent, home, roots, sep: path.sep, entries: entries.slice(0, 500), truncated: entries.length > 500, selectable: { ok: !why, reason: why } };
  }

  /** Suggestions for the "Folder kerja" box: sub-folders of the default root, by name. */
  const listFolders = () => fs.readdirSync(roots[0], { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => ({ label: d.name, value: d.name }));

  return { roots, restrict, home, resolve, browse, blockReason, listFolders };
}
