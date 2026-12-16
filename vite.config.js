import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // relative asset paths: the build runs from any folder or host
  build: { chunkSizeWarningLimit: 1200 },
  // Keep ephemera un-prebundled so its wasm asset paths stay intact.
  optimizeDeps: { exclude: ['@astrologer/ephemera'] },
  server: { host: true },
});
