/**
 * Saved offices. One frontend can know many; each "office" = one backend: { id, name, url, key }.
 * Offices (with their key) live in localStorage. Session tokens live in sessionStorage, per office,
 * so closing the tab means walking past the guard again.
 */
const LIST = 'vo.offices', SESSION = 'vo.session.';
const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');

export function normalizeUrl(input) {
  let s = String(input ?? '').trim();
  if (!s) throw new Error('URL wajib diisi');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'http://' + s;
  let u;
  try { u = new URL(s); } catch { throw new Error('URL tidak valid'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('URL harus diawali http:// atau https://');
  return (u.origin + u.pathname).replace(/\/+$/, ''); // origin + optional path prefix; no query or fragment
}

export function cleanOffice({ name, url, key }) {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim(), k = String(key ?? '').trim();
  if (!n || n.length > 40) throw new Error('Nama kantor 1-40 karakter');
  if (k.length < 8 || k.length > 200) throw new Error('Kunci kantor 8-200 karakter');
  return { name: n, url: normalizeUrl(url), key: k };
}

/** "#connect=<base64url JSON>" as printed by the backend: lets you add an office with one click. */
export function parseConnectLink(hash) {
  const m = /^#connect=([\w-]+)$/.exec(hash || '');
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
    return cleanOffice(j);
  } catch { return null; }
}

export class OfficeStore {
  constructor({ local = globalThis.localStorage, session = globalThis.sessionStorage } = {}) { this.local = local; this.session = session; }
  list() {
    try { const a = JSON.parse(this.local.getItem(LIST) || '[]'); return Array.isArray(a) ? a.filter((o) => o && o.id && o.url && o.key) : []; } catch { return []; }
  }
  #save(list) { this.local.setItem(LIST, JSON.stringify(list)); }
  get(id) { return this.list().find((o) => o.id === id) ?? null; }
  add(data) {
    const o = cleanOffice(data), list = this.list();
    if (list.some((x) => x.url === o.url)) throw new Error('Kantor dengan URL ini sudah ada');
    const office = { id: hex(), ...o };
    this.#save([...list, office]);
    return office;
  }
  update(id, data) {
    const o = cleanOffice(data), list = this.list(), i = list.findIndex((x) => x.id === id);
    if (i < 0) throw new Error('Kantor tidak ditemukan');
    if (list.some((x, j) => j !== i && x.url === o.url)) throw new Error('Kantor lain sudah memakai URL ini');
    if (list[i].url !== o.url || list[i].key !== o.key) this.clearSession(id); // a different server or key: old session is meaningless
    list[i] = { id, ...o };
    this.#save(list);
    return list[i];
  }
  remove(id) { this.#save(this.list().filter((o) => o.id !== id)); this.clearSession(id); }
  getSession(id) { try { const s = JSON.parse(this.session.getItem(SESSION + id) || 'null'); return s?.token ? s : null; } catch { return null; } }
  setSession(id, s) { this.session.setItem(SESSION + id, JSON.stringify({ token: s.token, username: s.username })); }
  clearSession(id) { this.session.removeItem(SESSION + id); }
}
