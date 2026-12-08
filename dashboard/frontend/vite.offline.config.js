import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Build for the single-file offline page (see make_offline.mjs): one entry, one JS bundle, one CSS file,
// every font and image inlined as a data URI, so the result opens from disk with no server.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist_offline',
    emptyOutDir: true,
    assetsInlineLimit: 100 * 1024 * 1024,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 8000,
    modulePreload: false,
    rollupOptions: { input: 'index.html', output: { inlineDynamicImports: true } },
  },
});
