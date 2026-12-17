import type { CapacitorConfig } from '@capacitor/cli';

// ⚠ appId: no se puede cambiar después de instalar el primer APK.
// Sin llave pública la app aceptaría paquetes sin firma: el build se detiene.
function requiredPublicKey(): string {
  const key = process.env['LIVE_UPDATE_PUBLIC_KEY'];
  if (!key?.includes('BEGIN PUBLIC KEY'))
    throw new Error('Falta LIVE_UPDATE_PUBLIC_KEY (llave pública de las actualizaciones)');
  return key;
}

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
      publicKey: requiredPublicKey(),
      readyTimeout: 10000,
      autoDeleteBundles: true,
    },
  },
};

export default config;
