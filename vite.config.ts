import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Workout Logger',
        short_name: 'WorkoutLog',
        description: 'iPhoneブラウザ・PWAに最適化した高速筋トレ記録アプリ',
        theme_color: '#0b0b0d',
        background_color: '#0b0b0d',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      }
    })
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (
            id.includes('/src/data/chainFoodCatalog') ||
            id.includes('/src/data/generalFoodCatalog') ||
            id.includes('/src/data/expandedFoodCatalog')
          ) {
            return 'food-catalog';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 3000,
    host: true
  }
});
