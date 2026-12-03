/** HTTP client for ONE office (backend). Every call carries the office key; calls after login also carry the session token. */
export class ApiError extends Error {
  constructor(message, { status = 0, code = '', data = null } = {}) { super(message); Object.assign(this, { status, code, data }); }
}

export function createApi({ office, getToken = () => null, fetchImpl = (...a) => globalThis.fetch(...a) }) {
  const headers = (extra = {}) => ({ 'x-office-key': office.key, ...(getToken() ? { authorization: `Bearer ${getToken()}` } : {}), ...extra });

  /** Resolves to the Response when ok; otherwise throws ApiError (code: unreachable | bad_key | no_session | ...). */
  async function raw(method, path, { body, signal } = {}) {
    let res;
    try {
      res = await fetchImpl(`${office.url}/api${path}`, { method, cache: 'no-store', signal, headers: headers(body !== undefined ? { 'content-type': 'application/json' } : {}), body: body !== undefined ? JSON.stringify(body) : undefined });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      throw new ApiError(`Tidak bisa menghubungi “${office.name}”. Periksa URL, pastikan server menyala dan mengizinkan alamat frontend ini (ALLOWED_ORIGINS).`, { code: 'unreachable' });
    }
    if (res.ok) return res;
    const data = await res.json().catch(() => null);
    throw new ApiError(data?.error || res.statusText || 'Gagal', { status: res.status, code: data?.code || '', data });
  }
  async function request(method, path, body) { return (await raw(method, path, { body })).json(); }
  return { raw, request };
}

/**
 * What state is this office in? Used by the office picker.
 * online | bad_key | origin | locked | unreachable   (+ name, setupRequired, authenticated when known)
 */
export async function probeOffice(office, fetchImpl) {
  const api = createApi({ office, fetchImpl });
  try { await api.raw('GET', '/health'); } catch { return { state: 'unreachable', detail: 'Server tidak menjawab (URL salah, server mati, atau alamat frontend ini belum diizinkan).' }; }
  try {
    const s = await api.request('GET', '/auth/status');
    return { state: 'online', name: s.name, setupRequired: s.setupRequired, authenticated: s.authenticated };
  } catch (e) {
    if (e.code === 'bad_key') return { state: 'bad_key', detail: 'Kunci kantor tidak cocok.' };
    if (e.code === 'bad_origin') return { state: 'origin', detail: 'Server menolak alamat frontend ini. Tambahkan ke ALLOWED_ORIGINS di backend.' };
    if (e.code === 'locked') return { state: 'locked', detail: 'Terlalu banyak percobaan kunci. Coba lagi nanti.' };
    return { state: 'unreachable', detail: e.message };
  }
}
