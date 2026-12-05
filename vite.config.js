import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { host: true }, // 允许手机通过局域网访问
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: { input: 'index.html' }
  }
});
