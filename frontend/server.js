import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
// connect-src allows any http(s) origin because the offices (backends) are chosen by the user at runtime.
const HEADERS = {
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-cache',
  'content-security-policy': "default-src 'self'; img-src 'self' data:; connect-src 'self' http: https:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

/** Static file server for the frontend. Knows nothing about backends: any static host (nginx, S3, Pages) would do. */
export function createFrontendServer({ publicDir = path.join(DIR, 'public') } = {}) {
  const root = path.resolve(publicDir);
  return http.createServer(async (req, res) => {
    const fail = (code, msg) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', ...HEADERS }); res.end(msg); };
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405, 'Method not allowed');
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return fail(400, 'Bad request'); }
    const file = path.normalize(path.join(root, pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + path.sep)) return fail(403, 'Forbidden');
    try {
      const data = await fs.readFile(file);
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', ...HEADERS });
      res.end(req.method === 'HEAD' ? undefined : data);
    } catch { fail(404, 'Not found'); }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 8080, host = process.env.HOST || '127.0.0.1';
  createFrontendServer().listen(port, host, () => console.log(`Virtual Office FRONTEND: http://${host}:${port}  (tambahkan kantor di sana; backend berjalan terpisah)`));
}
