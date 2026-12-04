import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/amazon-ads-optimizer/',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
