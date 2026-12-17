/* global self */
// Spike T-04, prueba 33: el service worker muestra el aviso que llega por Web Push.
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : { title: 'Katinails', body: '(sin texto)' };
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: '/icons/icon-192.png',
    }),
  );
});
