import fs from 'node:fs';
import path from 'node:path';

const FIELDS = ['id', 'name', 'role', 'desk', 'cwd', 'sandbox', 'model', 'threadId'];

/** Tiny JSON persistence for the roster (who works here, which folder, which Codex session). */
export class EmployeeStore {
  constructor(file) { this.file = file; }
  load() {
    try {
      const j = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return Array.isArray(j.employees) ? j.employees : [];
    } catch { return []; }
  }
  save(list) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, employees: list.map((e) => Object.fromEntries(FIELDS.map((k) => [k, e[k] ?? null]))) }, null, 2));
    fs.renameSync(tmp, this.file); // atomic replace
  }
}
