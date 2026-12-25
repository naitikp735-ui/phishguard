import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset URLs so the same build works at a domain root (vite preview)
  // and under a GitHub Pages project subpath (/<repo>/).
  base: './',
  build: {
    // three.js is ~600 kB minified on its own; one cached bundle is fine for a
    // single-page showcase, so don't warn at Vite's default 500 kB threshold.
    chunkSizeWarningLimit: 900,
  },
});
