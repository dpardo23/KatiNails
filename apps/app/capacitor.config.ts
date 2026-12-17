import type { CapacitorConfig } from '@capacitor/cli';

// ⚠ appId: no se puede cambiar después de instalar el primer APK.
const config: CapacitorConfig = {
  appId: 'com.katinails.app',
  appName: 'Katinails',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
  plugins: {
    // Spike T-04, prueba 29: la llave pública llega por variable al compilar (nunca la privada).
    LiveUpdate: {
      publicKey: process.env['LIVE_UPDATE_PUBLIC_KEY'],
      readyTimeout: 10000,
      autoDeleteBundles: true,
    },
  },
};

export default config;
