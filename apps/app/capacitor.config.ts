import type { CapacitorConfig } from '@capacitor/cli';

// ⚠ appId: no se puede cambiar después de instalar el primer APK.
const config: CapacitorConfig = {
  appId: 'com.katinails.app',
  appName: 'Katinails',
  webDir: 'dist',
  // El crema de la app, para que no se vea negro mientras carga.
  backgroundColor: '#F8F5EE',
  android: {
    allowMixedContent: false,
  },
};

export default config;
