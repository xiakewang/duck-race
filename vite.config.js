import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // host: 允许手机通过局域网访问；allowedHosts: 允许内网穿透域名访问
  server: { host: true, allowedHosts: true },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: { input: 'index.html' }
  }
});
