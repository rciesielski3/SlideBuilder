import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  base: './',
  define: { APP_VERSION: JSON.stringify(pkg.version) },
  build: {
    target: 'es2023',
    chunkSizeWarningLimit: 2000,
  },
});
