import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // O padrão só guarda js/css/html: aberto offline, o app subia com todos os
      // gatos quebrados (os sprites ficam em public/) e a fonte do sistema. Os
      // PNGs somam ~300 KB (cut_sprites_pixel.py), a fonte ~30 KB.
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,webmanifest}'],
      },
      manifest: {
        name: 'Gatos Táticos',
        short_name: 'Gatos Táticos',
        description: 'Autobattler de 4 jogadores: compre, posicione, funda.',
        theme_color: '#0d1330',
        background_color: '#0d1330',
        display: 'standalone',
        orientation: 'portrait',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
    }),
  ],
  server: { port: Number(process.env.PORT) || 5173 },
});
