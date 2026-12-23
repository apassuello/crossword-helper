import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { configDefaults } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: '127.0.0.1',  // Force IPv4
    proxy: {
      '/api': {
        // novice-readiness spec 0.2.4 §5 (I6): follows run.py's PORT (default 5000)
        target: `http://localhost:${process.env.PORT || 5000}`,
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: 'frontend/dist',
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['src/__tests__/setupTests.js'],
    globals: true,
    // The App.*.test.jsx files render the whole App and take about 3s per
    // test when their file runs alone. With every file running in parallel on
    // 4 cores, App.cluesImport's "leaves no clues" test hit vitest's 5s
    // default and failed, then passed on its own (2026-12-08). 15s was
    // passed in turn on slow CI runners by App.assistantPlace's "are off while"
    // tests, which take 3.5s alone (2026-12-23). 30s leaves room for that
    // contention; a test that is really hung still fails.
    testTimeout: 30000,
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
});