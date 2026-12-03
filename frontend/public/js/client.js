import { streamEvents } from './sse.js';

/**
 * Employee operations for one logged-in office. Server events are written into the AgentStore;
 * the rest of the app never sees the network.
 */
export function createClient(store, { api, office, onState, onAuthLost }) {
  let stop = null, info = { name: office.name, capacity: 6, codex: null, user: '' };
  const guard = async (p) => {
    try { return await p; } catch (e) { if (e.code === 'no_session' || e.code === 'bad_key') onAuthLost?.(e); throw e; }
  };
  const act = (id, verb, body = {}) => guard(api.request('POST', `/employees/${encodeURIComponent(id)}/${verb}`, body));

  function dispatch({ type, data }) {
    let d; try { d = JSON.parse(data); } catch { return; }
    if (type === 'snapshot') { info = { ...info, capacity: d.capacity, codex: d.codex }; store.replaceAll(d.employees); }
    else if (type === 'added') store.add(d.employee);
    else if (type === 'updated') store.patch(d.employee);
    else if (type === 'removed') store.remove(d.id);
    else if (type === 'status') store.apply(d);
    else if (type === 'transcript') store.appendTranscript(d.id, d.entry);
  }

  return {
    get name() { return info.name; }, get capacity() { return info.capacity; }, get codex() { return info.codex; }, get user() { return info.user; },
    /** Rejects when the office cannot be reached or the session/key is no good (then onAuthLost fires too). */
    async connect() {
      info = { ...info, ...(await guard(api.request('GET', '/office'))) };
      stop?.();
      stop = streamEvents({ open: (signal) => api.raw('GET', '/events', { signal }), onEvent: dispatch, onState, onFatal: onAuthLost });
    },
    close() { stop?.(); },
    async logout() { try { await api.request('POST', '/auth/logout', {}); } catch { /* leaving anyway */ } },
    add: (form) => guard(api.request('POST', '/employees', form)),
    prompt: (id, prompt) => act(id, 'prompt', { prompt }),
    stop: (id) => act(id, 'stop'), newSession: (id) => act(id, 'new-session'), leave: (id) => act(id, 'leave'), recall: (id) => act(id, 'recall'),
    remove: (id) => guard(api.request('DELETE', `/employees/${encodeURIComponent(id)}`)),
    detail: (id) => guard(api.request('GET', `/employees/${encodeURIComponent(id)}`)),
    workspaces: () => guard(api.request('GET', '/workspaces')),
    fs: (p) => guard(api.request('GET', '/fs?path=' + encodeURIComponent(p || ''))),
  };
}
