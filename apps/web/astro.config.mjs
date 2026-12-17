// @ts-check
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';

// CSP en <meta> con hashes
export default defineConfig({
  site: 'https://katinails.com',
  output: 'static',
  integrations: [react(), mdx(), sitemap()],
  security: {
    csp: {
      // Spike T-06: connect-src con Supabase del entorno, solo para los precios en vivo.
      directives: [
        `connect-src 'self' ${process.env['PUBLIC_SUPABASE_URL'] ?? 'http://127.0.0.1:56321'}`,
      ],
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
