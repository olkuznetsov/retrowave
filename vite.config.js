import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

// https://vite.dev/config/
// Dev server: the same isolation headers as public/_headers gives the player page in production
const isolatePlayer = {
  name: 'isolate-player',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (/^\/emulator(\.html)?(\?|$)/.test(req.url)) {
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
      }
      next();
    });
  },
};

export default defineConfig({
  plugins: [react(), isolatePlayer],
  build: {
    rollupOptions: {
      // Two pages: the React site and the standalone player (EmulatorJS + save states)
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        emulator: resolve(import.meta.dirname, 'emulator.html'),
      },
      output: {
        // Long-lived vendor chunks: an app change doesn't re-download React or Firebase
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (/[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) return 'react';
          if (/[\\/]@?firebase[\\/](firestore|webchannel-wrapper)/.test(id)) return 'firestore';
          if (/[\\/]@?firebase[\\/]/.test(id) || /[\\/](idb|tslib)[\\/]/.test(id)) return 'firebase';
          if (/[\\/](framer-motion|motion-dom|motion-utils)[\\/]/.test(id)) return 'motion';
          return undefined;
        },
      },
    },
  },
})
