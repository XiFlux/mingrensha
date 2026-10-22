// Local test fixture only. Production uses Nginx; start.sh never invokes Node.
import http from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { resolve, join, sep, extname } from 'node:path';
if (process.env.STATIC_TEST_MODE !== 'true') throw new Error('This fixture requires explicit STATIC_TEST_MODE=true');
if (!process.env.STATIC_UPLOAD_DIR || !process.env.STATIC_API_ORIGIN) throw new Error('Set STATIC_UPLOAD_DIR and STATIC_API_ORIGIN to the isolated test fixture explicitly');
const web = resolve('dist');
const uploads = resolve(process.env.STATIC_UPLOAD_DIR);
const backend = new URL(process.env.STATIC_API_ORIGIN);
if (!['127.0.0.1', '[::1]'].includes(backend.hostname)) throw new Error('Test backend must be loopback');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
const server = http.createServer((req, res) => {
  let path; try { path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400).end(); return; }
  if (path.split('/').some(p => p.startsWith('.')) || /^\/(?:backend|data|run|backups|releases)(?:\/|$)/.test(path)) { res.writeHead(404).end(); return; }
  if (path.startsWith('/api/') || path.startsWith('/health/')) {
    const headers = { ...req.headers, 'x-forwarded-for': process.env.STATIC_TEST_CLIENT_IP || req.socket.remoteAddress.replace(/^::ffff:/, ''), 'x-forwarded-proto': 'http' };
    const upstream = http.request(new URL(req.url, backend), { method: req.method, headers }, r => { res.writeHead(r.statusCode, r.headers); r.on('error', () => res.destroy()); r.pipe(res); });
    res.on('close', () => upstream.destroy());
    upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); }); req.pipe(upstream); return;
  }
  if (path === '/admin') { res.writeHead(308, { Location: '/admin/' }).end(); return; }
  let base = web, suffix = path;
  if (path.startsWith('/uploads/')) { base = uploads; suffix = path.slice('/uploads/'.length); }
  else if (path.startsWith('/admin/media/')) { base = join(web, 'assets'); suffix = path.slice('/admin/media/'.length); }
  let file = resolve(base, '.' + sep + suffix.replace(/^\/+/, ''));
  if (file !== base && !file.startsWith(base + sep)) { res.writeHead(404).end(); return; }
  try { if (statSync(file).isDirectory()) file = join(file, 'index.html'); if (!statSync(file).isFile()) throw new Error('missing'); }
  catch { if (/^\/(uploads|_app|assets|admin\/(assets|media))\//.test(path) || extname(path)) { res.writeHead(404).end(); return; } file = join(web, path.startsWith('/admin/') ? 'admin/index.html' : 'index.html'); }
  res.setHeader('Content-Type', extname(file)==='.webmanifest'?'application/manifest+json':types[extname(file)] || 'application/octet-stream');
  res.setHeader('Cache-Control', /^\/(?:_app|admin\/assets|uploads)\//.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');
  createReadStream(file).on('error', () => { if (!res.headersSent) res.writeHead(404); res.end(); }).pipe(res);
});
server.listen(Number(process.env.STATIC_CHECK_PORT || 5183), '127.0.0.1', () => console.log('Test-only static/proxy fixture ready'));
process.on('SIGTERM', () => server.close());
