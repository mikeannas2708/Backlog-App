import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// GitHub Pages kann keine eigenen Header senden, deshalb steht die Inhaltsrichtlinie in der Seite.
const policy = {
  name: 'inhaltsrichtlinie', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy', content:
    "default-src 'self'; img-src 'self' https: data:; media-src 'self' https: blob:; connect-src 'self' https://*.supabase.co http://localhost:3000 https://*.steamstatic.com; "
    + "frame-src https://www.youtube-nocookie.com; style-src 'self' 'unsafe-inline'; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'" } }],
};

export default defineConfig({
  root: 'client', envDir: '..', base: './', plugins: [react(), policy],
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 700 },
  server: { fs: { allow: ['..'] } },
});
