import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist/web',
    emptyOutDir: true,
    ...(process.env.COVERAGE && { sourcemap: true, minify: false }),
  },
  server: { port: 5200, proxy: { '/api': { target: 'http://127.0.0.1:4350', ws: true } } },
});
