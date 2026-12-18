import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '../..', '');
  return {
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: ['icon.svg'],
        manifest: {
          name: 'Openfolio — Build it. Download it. Own it.',
          short_name: 'Openfolio',
          description: 'A free, local-first website builder',
          theme_color: '#101b18',
          background_color: '#f6f7f2',
          display: 'standalone',
          icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
        },
        workbox: {
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          globPatterns: ['**/*.{js,css,html,svg,woff2}'],
          maximumFileSizeToCacheInBytes: 4000000,
        },
      }),
    ],
    server: { proxy: { '/api': env.BACKEND_URL || 'http://127.0.0.1:3001' } },
    build: { chunkSizeWarningLimit: 900 },
  };
});
