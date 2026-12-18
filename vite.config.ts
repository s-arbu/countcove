import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [cloudflare()],
  // Let the Worker handle cross-origin requests for event endpoints.
  server: { cors: false },
  preview: { cors: false },
});
