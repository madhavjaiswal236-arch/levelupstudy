import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import { defineConfig, loadEnv, Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function virtualFirebasePlugin(): Plugin {
  const virtualModuleId = 'virtual:firebase-config';
  const resolvedVirtualModuleId = '\0' + virtualModuleId;

  return {
    name: 'virtual-firebase-config',
    resolveId(id: string) {
      if (id === virtualModuleId || id.includes('firebase-applet-config.json')) {
        return resolvedVirtualModuleId;
      }
      return null;
    },
    load(id: string) {
      if (id === resolvedVirtualModuleId) {
        const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
        let config = {};
        if (fs.existsSync(configPath)) {
          try {
            config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
          } catch (e) {
            config = {};
          }
        }
        return `export default ${JSON.stringify(config)};`;
      }
      return null;
    }
  };
}

function disableViteHmrPlugin(): Plugin {
  return {
    name: 'disable-vite-hmr-transport',
    apply: 'serve',
    transformIndexHtml: {
      order: 'pre',
      handler() {
        return [
          {
            tag: 'script',
            attrs: { type: 'text/javascript' },
            children: `
              (function() {
                var origError = console.error;
                console.error = function() {
                  for (var i = 0; i < arguments.length; i++) {
                    var s = String(arguments[i] || '');
                    if (s.indexOf('[vite]') !== -1 || s.indexOf('WebSocket') !== -1 || s.indexOf('websocket') !== -1 || s.indexOf('vite-pwa-plugin') !== -1) return;
                  }
                  return origError.apply(console, arguments);
                };
                window.addEventListener('unhandledrejection', function(e) {
                  var msg = (e && e.reason && (e.reason.message || String(e.reason))) || '';
                  if (msg.indexOf('WebSocket') !== -1 || msg.indexOf('websocket') !== -1 || msg.indexOf('[vite]') !== -1) {
                    e.preventDefault();
                    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
                  }
                }, true);
                window.addEventListener('error', function(e) {
                  var msg = (e && (e.message || String(e.error))) || '';
                  if (msg.indexOf('WebSocket') !== -1 || msg.indexOf('websocket') !== -1 || msg.indexOf('[vite]') !== -1) {
                    e.preventDefault();
                    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
                  }
                }, true);
              })();
            `,
            injectTo: 'head-prepend',
          },
        ];
      },
    },
    transform(code: string, id: string) {
      if (id.includes('vite/dist/client/client.mjs') || id.includes('@vite/client')) {
        return code
          .replace(
            /const transport = normalizeModuleRunnerTransport[\s\S]*?\);\s*let willUnload = false;/,
            `const transport = {
  connect: async () => {},
  disconnect: async () => {},
  send: async () => {}
};
let willUnload = false;`
          )
          .replace(
            /error:\s*\(err\)\s*=>\s*console\.error\("\[vite\]",\s*err\)/,
            'error: () => {}'
          )
          .replace(
            /console\.error\(`\[vite\] failed to connect to websocket[\s\S]*?throw e;\s*}/,
            `/* ignored websocket error */ }`
          )
          .replace(
            /async function waitForSuccessfulPing[\s\S]*?while\s*\(true\)[\s\S]*?}\s*}\s*}/,
            'async function waitForSuccessfulPing() {}'
          );
      }
      return null;
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [
      virtualFirebasePlugin(),
      disableViteHmrPlugin(),
      react(), 
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'theme-init.js', 'robots.txt', 'sitemap.xml'],
        manifest: {
          id: '/',
          name: 'LevelUp Study - High Performance Productivity & Study Tracker',
          short_name: 'LevelUp',
          description: 'A gamified, high-performance study tracker and adaptive backlog productivity ecosystem for JEE and NEET students.',
          theme_color: '#000000',
          background_color: '#000000',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            { src: '/app-icon.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/logo.png', sizes: '512x512', type: 'image/png', purpose: 'any' }
          ]
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/vendor-three-*.js',
            '**/html2canvas*.js',
            '**/index.es-*.js',
            '**/purify.es-*.js',
            '**/exportPdf-*.js',
            '**/og-image.png',
            '**/logo.png',
            '**/life-os/**',
          ],
          runtimeCaching: [
            {
              urlPattern: /\/life-os\/assets\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'levelup-life-os-assets-v2',
                expiration: { maxEntries: 60, maxAgeSeconds: 30 * 24 * 60 * 60 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\/life-os\/.*/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'levelup-life-os-code-v2',
                networkTimeoutSeconds: 3,
                expiration: { maxEntries: 80, maxAgeSeconds: 7 * 24 * 60 * 60 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\/assets\/.*\.(?:js|css)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'levelup-lazy-assets',
                expiration: { maxEntries: 60, maxAgeSeconds: 30 * 24 * 60 * 60 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /\.(?:png|svg|woff2)$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'levelup-media',
                expiration: { maxEntries: 40, maxAgeSeconds: 30 * 24 * 60 * 60 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/__\//,
            /^\/(?:home|pricing|refund|privacy|terms)\/?(?:\?|$)/,
            /^\/(?:sitemap\.xml|robots\.txt|llms\.txt)/,
            /^\/life-os\//,
            /\.html(?:\?|$)/,
          ],
        },
        devOptions: {
          enabled: false,
        }
      })
    ],
    esbuild: mode === 'production' ? { drop: ['console', 'debugger'] } : undefined,
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      target: 'es2020',
      cssCodeSplit: true,
      chunkSizeWarningLimit: 1500,
      minify: 'esbuild',
      rollupOptions: {
        output: {
          manualChunks(id) {
            const normalized = id.replace(/\\/g, '/');
            if (!normalized.includes('/node_modules/')) return;
            if (
              normalized.includes('/node_modules/clsx/') ||
              normalized.includes('/node_modules/tailwind-merge/') ||
              normalized.includes('/node_modules/class-variance-authority/')
            ) {
              return 'vendor-ui';
            }
            if (normalized.includes('/node_modules/recharts/')) return 'vendor-charts';
            if (
              normalized.includes('/node_modules/firebase/') ||
              normalized.includes('/node_modules/@firebase/')
            ) {
              return 'vendor-firebase';
            }
            if (normalized.includes('/node_modules/three/')) return 'vendor-three';
            if (
              normalized.includes('/node_modules/motion/') ||
              normalized.includes('/node_modules/framer-motion/')
            ) {
              return 'vendor-motion';
            }
            if (normalized.includes('/node_modules/lucide-react/')) return 'vendor-icons';
            if (normalized.includes('/node_modules/@dnd-kit/')) return 'vendor-dnd';
            if (normalized.includes('/node_modules/date-fns/')) return 'vendor-date';
          }
        }
      }
    },
    server: {
      hmr: false,
    },
  };
});
