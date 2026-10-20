import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react(), { name: 'admin-artwork-alias', configureServer(server) {
    server.middlewares.use((request, _response, next) => {
      if (request.url?.startsWith('/admin/media/')) request.url = request.url.replace('/admin/media/', '/assets/');
      next();
    });
  } }],
  base: '/',
  build: { outDir: 'dist', assetsDir: '_app', emptyOutDir: true },
  server: { proxy: { '/api': process.env.DEV_API_ORIGIN ?? 'http://127.0.0.1:8080', '/health': process.env.DEV_API_ORIGIN ?? 'http://127.0.0.1:8080' }, fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.tools/**', '**/backend/**', '**/data/**', '**/run/**', '**/backups/**', '**/.aiproject/**', '**/.cache/**', '**/releases/**', '**/current/**', '**/previous/**'] } },
});
