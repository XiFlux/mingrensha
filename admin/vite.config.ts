import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReadStream, statSync } from 'node:fs';
import { artPack } from '../scripts/art-pack.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const artwork = resolve(repo, 'public/assets');
const media: Plugin = { name: 'admin-artwork', configureServer(server) {
  server.middlewares.use((req, res, next) => {
    const match = (req.url?.split('?')[0] ?? '').match(/^\/(?:admin\/)?media\/(.+)$/);
    if (!match) return next();
    let path: string;
    try { path = resolve(artwork, decodeURIComponent(match[1])); } catch { res.statusCode = 400; res.end(); return; }
    if (!path.startsWith(artwork + sep)) { res.statusCode = 403; res.end(); return; }
    try { if (!statSync(path).isFile()) return next(); } catch { res.statusCode = 404; res.end(); return; }
    const mime: Record<string,string> = {png:'image/png',webp:'image/webp',jpg:'image/jpeg',jpeg:'image/jpeg',ogg:'audio/ogg',mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4'};
    res.setHeader('Content-Type', mime[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream');
    createReadStream(path).on('error', () => res.destroy()).pipe(res);
  });
} };

export default defineConfig({
  root: resolve(repo, 'admin'), base: '/admin/', publicDir: false,
  plugins: [react(), media, artPack({ admin: true })],
  server: { port: 5182, host: '127.0.0.1', fs: { allow: [repo], deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.tools/**', '**/backend/**', '**/data/**', '**/run/**', '**/backups/**', '**/.aiproject/**', '**/.cache/**', '**/releases/**', '**/current/**', '**/previous/**'] }, proxy: { '/api': process.env.ADMIN_API_ORIGIN ?? 'http://127.0.0.1:8080', '/health': process.env.ADMIN_API_ORIGIN ?? 'http://127.0.0.1:8080' } },
  build: { outDir: resolve(repo, 'dist/admin'), assetsDir: 'assets', emptyOutDir: true },
});
