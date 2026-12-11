import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  output: 'server',
  session: false,
  server: { host: '127.0.0.1' },
  vite: {
    server: {
      cors: false,
      fs: {
        deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.dev.vars', '**/.dev.vars.*', '**/.wrangler/**', '**/dist/server/**'],
      },
    },
  },
  adapter: cloudflare({ imageService: 'compile' }),
  build: { inlineStylesheets: 'never' },
  trailingSlash: 'never',
  devToolbar: { enabled: false },
});
