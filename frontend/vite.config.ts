import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const port = 3001;
const publicOrigin = process.env.APP_PUBLIC_ORIGIN ? new URL(process.env.APP_PUBLIC_ORIGIN) : null;
const publicDevHost =
  publicOrigin?.protocol === 'http:' && publicOrigin.port === String(port)
    ? publicOrigin.hostname.replace(/^\[|\]$/g, '')
    : undefined;

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'sockjs-client': 'sockjs-client/dist/sockjs.js',
    },
  },
  server: {
    host: publicDevHost ?? '127.0.0.1',
    allowedHosts: publicDevHost ? [publicDevHost] : [],
    port,
    strictPort: true,
    proxy: {
      '^/api(?:/|$)': { target: 'http://127.0.0.1:3000', changeOrigin: true },
      '^/ws(?:/|$)': { target: 'http://127.0.0.1:3000', ws: true, changeOrigin: true },
    },
  },
});
