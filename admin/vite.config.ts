import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

export default defineConfig({
  plugins: [react()],
  server: { port: 5182, host: '127.0.0.1', fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.tools/**', '**/backend/**'] }, proxy: { '/api': process.env.ADMIN_API_ORIGIN ?? 'http://127.0.0.1:8080', '/health': process.env.ADMIN_API_ORIGIN ?? 'http://127.0.0.1:8080' } },
  build: { outDir: 'output/admin-dist', emptyOutDir: true, rollupOptions: { input: resolve(process.cwd(), 'admin/index.html') } },
});
