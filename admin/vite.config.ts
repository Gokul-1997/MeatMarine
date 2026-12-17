import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The API serves the built panel at /admin (backend/src/admin-web.ts).
// `npm run dev` serves it at http://localhost:5174/admin/ and forwards /api and /media (photos) to the local API.
// The sample product photos come from the customer app's folder (src/placeholders.ts), so the dev server may read ../mobile.
export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  server: {
    port: 5174,
    proxy: { '/api': 'http://localhost:4000', '/media': 'http://localhost:4000' },
    fs: { allow: ['..'] },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
