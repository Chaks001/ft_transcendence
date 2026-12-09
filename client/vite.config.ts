import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

// Adresse du serveur NestJS en développement (à changer si le port 3000 est déjà pris).
const api = process.env.API_TARGET ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // Le client lit le code partagé directement en TypeScript.
      '@quiz/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
    },
  },
  build: {
    // Phaser pèse plus de 1 Mo : la limite par défaut (500 ko) n'est pas adaptée à un jeu.
    chunkSizeWarningLimit: 2500,
  },
  server: {
    // En développement, Vite redirige l'API et Socket.IO vers le serveur NestJS local.
    proxy: {
      '/api': api,
      '/socket.io': { target: api, ws: true },
    },
  },
});
