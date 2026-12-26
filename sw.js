// Service worker: permite abrir la app sin conexión. Cambie VERSION en cada publicación para forzar la actualización.
const VERSION = 'prestamos-v2.22.0';
const APP = ['./', 'index.html', 'firmar.html', 'css/styles.css', 'js/app.js', 'js/calc.js', 'js/store.js', 'js/pdf.js', 'js/email.js', 'js/ui.js',
  'js/comun.js', 'js/legal.js', 'js/firma.js', 'js/firmar.js', 'js/pagare-ui.js', 'js/form-prestamo.js', 'js/consignacion.js', 'js/editores.js', 'js/informes.js', 'js/recordatorios.js', 'js/inventario.js', 'js/inventario-ui.js', 'js/fotos.js', 'js/escaner.js', 'js/excel.js', 'js/usuarios-ui.js', 'js/auditoria.js', 'js/importar.js', 'js/xlsx.js', 'js/plantilla-ui.js', 'js/vendedor.js', 'js/continuidad.js', 'js/compartir-acceso.js', 'js/categorias-ui.js', 'js/ensayo.js', 'js/avisos.js', 'js/simulador.js', 'js/conectar.js', 'icons/guia-iphone.png', 'icons/guia-android.png', 'js/venta.js', 'js/informe-ventas.js', 'js/propietarios.js', 'js/propietarios-ui.js', 'js/trm.js', 'js/catalogo.js', 'js/kits.js', 'js/kits-ui.js', 'js/kits-vendedor.js', 'js/precios-ui.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(APP)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Nunca cachear datos de sincronización ni el servicio de correo
  if (url.hostname.endsWith('supabase.co') || url.hostname.includes('script.google')) return;
  // Librerías de PDF y tipografía (CDN): caché primero
  if (url.hostname === 'cdn.jsdelivr.net' || url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com')) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { const cp = res.clone(); caches.open(VERSION).then(c => c.put(e.request, cp)); return res; })));
    return;
  }
  if (url.origin !== location.origin) return;
  // Archivos de la app: red primero (para recibir actualizaciones), caché si no hay conexión
  e.respondWith(fetch(e.request).then(res => { const cp = res.clone(); caches.open(VERSION).then(c => c.put(e.request, cp)); return res; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});

// v2.21 · notificaciones de cobros (enviadas por la función avisos-prestamos de Supabase)
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Mis Préstamos', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Mis Préstamos', {
    body: d.body || '', tag: d.tag || 'cobros', renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', data: { url: d.url || '#/cobros' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const destino = new URL('./' + (e.notification.data?.url || '#/cobros'), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope)) { w.navigate(destino).catch(() => null); return w.focus(); }
    return self.clients.openWindow(destino);
  }));
});
