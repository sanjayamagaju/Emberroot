import { defineConfig } from 'vite';

/** Record which commit a deployed page was built from: <meta name="build" content="...">. */
const buildStamp = {
  name: 'build-stamp',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'build', content: process.env.GITHUB_SHA?.slice(0, 7) ?? 'local' }, injectTo: 'head' }],
};

export default defineConfig({
  base: './',
  plugins: [buildStamp],
  server: { port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
