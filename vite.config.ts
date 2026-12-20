import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    // Dedicated port so the double-click launcher never collides with other apps.
    port: 5180,
    open: true,
    proxy: {
      '/api': {
        // Pin IPv4: server.js binds 127.0.0.1:3001, while "localhost" may
        // resolve to ::1 first and land on another app squatting port 3001.
        target: 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
});
