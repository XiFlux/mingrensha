import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/',
  build: { outDir: 'dist', assetsDir: '_app', emptyOutDir: true },
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.tools/**', '**/backend/**', '**/data/**', '**/run/**', '**/backups/**', '**/.aiproject/**', '**/.cache/**', '**/releases/**', '**/current/**', '**/previous/**'] } },
});
