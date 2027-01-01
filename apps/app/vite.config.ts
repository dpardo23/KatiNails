import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { buildCsp, buildHeadersFile } from './config/csp.ts';
import { findShadowedEnv, parseAppEnv, type AppEnv } from './config/env.ts';
import { buildPreloadRules } from './config/preload.ts';

// Web: la CSP y los encabezados van en dist/_headers (Cloudflare).
// APK (--mode android): no hay _headers; la CSP va en un <meta> del index.html.
function securityPolicy(env: AppEnv, android: boolean): Plugin {
  return {
    name: 'katinails-security-policy',
    apply: 'build',
    transformIndexHtml() {
      if (!android) return [];
      return [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: buildCsp(env, 'android') },
          injectTo: 'head-prepend',
        },
      ];
    },
    generateBundle(_options, bundle) {
      if (android) return;
      const chunks = Object.values(bundle).filter((file) => file.type === 'chunk');
      const source = buildHeadersFile(env) + buildPreloadRules(chunks);
      this.emitFile({ type: 'asset', fileName: '_headers', source });
    },
  };
}

// En el build del APK no hay service worker: las actualizaciones llegan en vivo desde R2.
export default defineConfig(({ command, mode }) => {
  const android = mode === 'android';
  const plugins = [
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    VitePWA({
      disable: android,
      registerType: 'prompt',
      // Las letras también quedan guardadas: sin conexión la app se ve igual.
      workbox: { globPatterns: ['**/*.{js,css,html,woff2}'] },
      manifest: {
        name: 'Katinails',
        short_name: 'Katinails',
        lang: 'es',
        start_url: '/',
        display: 'standalone',
        // Crema de la marca.
        theme_color: '#f8f5ee',
        background_color: '#f8f5ee',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          // Con margen: Android lo recorta en círculo o cuadrado.
          {
            src: '/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ];
  if (command === 'build') {
    // Si el modo tiene su archivo (.env.staging, .env.android…), la terminal no puede pisarlo.
    for (const file of [`.env.${mode}`, `.env.${mode}.local`]) {
      if (!existsSync(file)) continue;
      const shadowed = findShadowedEnv(parseEnv(readFileSync(file, 'utf8')), process.env);
      if (shadowed.length > 0) {
        throw new Error(
          `${shadowed.join(', ')} de la terminal pisan ${file}. Compila sin ellas: env -u ${shadowed.join(' -u ')} …`,
        );
      }
    }
    const env = parseAppEnv(loadEnv(mode, process.cwd(), 'VITE_'));
    plugins.push(securityPolicy(env, android));
  }
  return {
    plugins,
    build: {
      target: ['chrome111', 'edge111', 'safari16.4'],
      // Lo que se carga siempre al abrir va en dos archivos que bajan a la vez. Repartido solo, cada
      // pantalla que comparte código suma descargas; en uno, tarda más en arrancar. Las dos cosas
      // atrasan la primera vista.
      // `account` junta lo que comparten las pantallas de cuenta. PageTitle queda afuera: también lo usan
      // el inicio y los paneles, que cargarían todo. `form` junta lo que usan los formularios de
      // "/login", "/register", "/complete-profile" y el código del correo; `steps`, lo que "/register"
      // comparte con "/recover" y los documentos. Sueltos, "/register" bajaría tres archivos más.
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'react', test: /node_modules\/(react-dom|scheduler)\// },
              { name: 'initial', tags: ['$initial'] },
              {
                name: 'form',
                test: /node_modules\/(react-hook-form|react-i18next|html-parse-stringify)\//,
              },
              {
                name: 'account',
                test: /src\/(components(?!\/PageTitle)|lib)\//,
                minShareCount: 4,
              },
              {
                name: 'steps',
                test: /src\/(components\/(DocumentLink|NewPasswordHelp|StepProgress)|lib\/(breached-password|password-issue))\./,
                minShareCount: 2,
              },
            ],
          },
        },
      },
    },
  };
});
