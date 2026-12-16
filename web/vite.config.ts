import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Em desenvolvimento, rode `agentwsmmga ui --no-open` (porta 4545) e `npm run dev` aqui: o Vite repassa /api.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: { outDir: '../dist/web', emptyOutDir: true },
  server: { proxy: { '/api': { target: 'http://127.0.0.1:4545', headers: { host: '127.0.0.1:4545' } } } }
});
