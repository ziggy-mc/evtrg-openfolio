import { defineConfig } from 'vite';
import { loadEnvironment, repositoryRoot } from '../../packages/shared/src/environment';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig(({ mode }) => {
  const env = loadEnvironment(mode, 'apps/web').env;
  return {
    define: { __APP_BUILD__: JSON.stringify(process.env.APP_BUILD_NUMBER || 'dev') },
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['icon.svg'],
        manifest: {
          name: 'Openfolio — Build it. Download it. Own it.',
          short_name: 'Openfolio',
          description: 'A free, local-first website builder',
          theme_color: '#09090b',
          background_color: '#09090b',
          display: 'standalone',
          icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
        },
        workbox: {
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/preview(?:\/|$)/],
          globPatterns: ['**/*.{js,css,html,svg,woff2}'],
          maximumFileSizeToCacheInBytes: 4000000,
        },
      }),
    ],
    envDir: repositoryRoot,
    server: {
      host: '0.0.0.0',
      port: Number(env.DEV_PORT || 3000),
      strictPort: true,
      proxy: {
        '/api': env.BACKEND_URL || `http://127.0.0.1:${env.PORT || 3001}`,
        '/preview': env.BACKEND_URL || `http://127.0.0.1:${env.PORT || 3001}`,
      },
    },
    build: { chunkSizeWarningLimit: 900 },
  };
});
