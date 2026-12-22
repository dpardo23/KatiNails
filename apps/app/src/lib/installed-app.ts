import { Capacitor } from '@capacitor/core';

/** App instalada: el APK, o la web agregada a la pantalla de inicio. */
export function isInstalledApp(): boolean {
  // Safari en iOS avisa con esta propiedad propia.
  const isIosApp = 'standalone' in navigator && navigator.standalone === true;
  return (
    Capacitor.isNativePlatform() || isIosApp || matchMedia('(display-mode: standalone)').matches
  );
}
