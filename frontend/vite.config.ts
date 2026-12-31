import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages serves this repository below /DIASPORA-KE/.
  base: process.env.GITHUB_ACTIONS === 'true' ? '/DIASPORA-KE/' : '/',
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const modulePath = id.replaceAll('\\', '/');
          if (
            modulePath.includes('/node_modules/react/') ||
            modulePath.includes('/node_modules/react-dom/') ||
            modulePath.includes('/node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }
          if (
            modulePath.includes('/node_modules/react-router/') ||
            modulePath.includes('/node_modules/react-router-dom/')
          ) {
            return 'router-vendor';
          }
          if (modulePath.includes('/node_modules/@supabase/')) return 'supabase-vendor';
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
