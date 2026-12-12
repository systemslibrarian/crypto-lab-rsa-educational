import { defineConfig } from 'vite';
import pyodideAssets from 'crypto-lab-hidden-bit/vite-pyodide';
import pythonKit from 'crypto-lab-hidden-bit/vite-python-kit';

// Served from a GitHub Pages project subpath. The standardization pass (Part C)
// verifies this matches the repo name exactly.
export default defineConfig({
  base: '/crypto-lab-rsa-educational/',
  plugins: [
    pyodideAssets(),
    pythonKit({
      fileName: 'rsa-educational-python-kit.zip',
      prefix: 'rsa-educational-python-kit',
    }),
  ],
  build: {
    sourcemap: true,
    rollupOptions: { input: { index: 'index.html' } },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
