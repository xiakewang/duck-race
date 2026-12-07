import { defineConfig } from 'vite';
import { existsSync } from 'node:fs';

/**
 * 构建时将打包产出的 CSS 资源直接内联进 index.html，避免移动端弱网下出现无样式 HTML。
 */
function inlineCssPlugin() {
  return {
    name: 'inline-css-plugin',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const htmlAsset = bundle['index.html'];
      if (!htmlAsset || htmlAsset.type !== 'asset') return;

      let html = typeof htmlAsset.source === 'string'
        ? htmlAsset.source
        : new TextDecoder().decode(htmlAsset.source);

      const usedCssKeys = new Set();
      html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, (tag) => {
        const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
        if (!hrefMatch) return tag;
        const key = hrefMatch[1].replace(/^(?:\.\/|\/)+/, '');
        const cssAsset = bundle[key];
        if (!cssAsset || cssAsset.type !== 'asset') return tag;

        const rawCss = typeof cssAsset.source === 'string'
          ? cssAsset.source
          : new TextDecoder().decode(cssAsset.source);
        const safeCss = rawCss.replace(/<\/style>/gi, '<\\/style>');
        usedCssKeys.add(key);
        return `<style>${safeCss}</style>`;
      });

      for (const key of usedCssKeys) {
        delete bundle[key];
      }
      htmlAsset.source = html;
    }
  };
}

export default defineConfig({
  base: './',
  // 构建时检测 public/bgm.mp3：存在才会在运行时去加载(不存在则不发任何请求，使用内置合成器)
  define: { __HAS_BGM__: JSON.stringify(existsSync('public/bgm.mp3')) },
  plugins: [inlineCssPlugin()],
  // host: 允许手机通过局域网访问；allowedHosts: 允许内网穿透域名访问
  // 本地联调：/api 与 /ws 转给 wrangler dev(端口 8787)
  server: {
    host: true,
    allowedHosts: true,
    proxy: { '/api': 'http://127.0.0.1:8787', '/ws': { target: 'ws://127.0.0.1:8787', ws: true } }
  },
  build: {
    target: 'es2020', // 兼容 iOS Safari 14+ / 国内主流内核
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: 'index.html',
      output: {
        // three 单独拆成 three-vendor：业务代码改动不会让引擎缓存失效，也降低单文件体积
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three-vendor';
        }
      }
    }
  }
});
