import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const rawTarget = (env.VITE_BACKEND_URL || env.VITE_WS_URL || env.VITE_API_URL || '')
    .trim()
    .replace(/\/api(\/v1)?\/?$/, '');
  const backendTarget = /^https?:\/\//.test(rawTarget) ? rawTarget : 'http://localhost:5001';

  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: '0.0.0.0',
      port: 5174,
      proxy: {
        '/api': {
          target: backendTarget,
          changeOrigin: true,
          secure: false,
        },
        '/socket.io': {
          target: backendTarget,
          ws: true,
          changeOrigin: true,
          secure: false,
        },
      },
    },
  };
});
