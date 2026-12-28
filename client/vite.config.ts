import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { devOrigin } from './dev-origin';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig(({ mode }) => {
  // Only for the local dev server; none of this reaches the built client.
  const env = loadEnv(mode, repoRoot, ['CLIENT_', 'PORT', 'APP_ORIGIN']);
  return {
    plugins: [
      react(),
      tailwindcss(),
      devOrigin(env.APP_ORIGIN || 'http://127.0.0.1:5000'),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      host: '127.0.0.1',
      port: Number(env.CLIENT_PORT || 5000),
      strictPort: true,
      allowedHosts: env.CLIENT_ALLOWED_HOSTS?.split(',').filter(Boolean),
      proxy: { '/api': `http://127.0.0.1:${env.PORT || 3010}` },
    },
    build: { assetsInlineLimit: 0 },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test-setup.ts'],
    },
  };
});
