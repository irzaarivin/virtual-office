/** Server-Sent Events over fetch(): EventSource cannot send the office key / Authorization headers. */
export function createSseParser(onEvent) {
  let buf = '';
  return (chunk) => {
    buf = (buf + chunk).replace(/\r\n/g, '\n');
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      const ev = { type: 'message', data: '' };
      for (const line of block.split('\n')) {
        if (!line || line.startsWith(':')) continue; // comment / keep-alive
        const j = line.indexOf(':'), field = j < 0 ? line : line.slice(0, j);
        let val = j < 0 ? '' : line.slice(j + 1);
        if (val.startsWith(' ')) val = val.slice(1);
        if (field === 'event') ev.type = val; else if (field === 'data') ev.data += (ev.data ? '\n' : '') + val;
      }
      if (ev.data !== '') onEvent(ev);
    }
  };
}

/**
 * Keeps a stream open, reconnecting with backoff. open(signal) must resolve to a Response or throw (ApiError with status).
 * 401/403 are fatal (onFatal) because retrying cannot fix a dead session or a wrong key. Returns stop().
 */
export function streamEvents({ open, onEvent, onState, onFatal, backoff = [1000, 2000, 5000, 10000] }) {
  const ctrl = new AbortController();
  let stopped = false;
  (async () => {
    let attempt = 0;
    while (!stopped) {
      onState?.(attempt ? 'reconnecting' : 'connecting');
      try {
        const res = await open(ctrl.signal);
        attempt = 0; onState?.('live');
        const parse = createSseParser(onEvent), dec = new TextDecoder(), reader = res.body.getReader();
        for (;;) { const { done, value } = await reader.read(); if (done) break; parse(dec.decode(value, { stream: true })); }
      } catch (e) {
        if (stopped) return;
        if (e?.status === 401 || e?.status === 403) { onFatal?.(e); return; }
      }
      if (stopped) return;
      onState?.('reconnecting');
      await new Promise((r) => setTimeout(r, backoff[Math.min(attempt++, backoff.length - 1)]));
    }
  })();
  return () => { stopped = true; ctrl.abort(); };
}
