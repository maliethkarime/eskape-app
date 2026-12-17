// Guarda la app en el equipo para que abra sin internet.
const V = 'eskape-v4';
const FILES = ['./', 'index.html', 'styles.css', 'js/app.js', 'js/store.js', 'js/sync.js', 'js/print.js', 'js/ui.js', 'js/ctx.js', 'js/inv.js', 'js/fin.js', 'fonts/inter.woff2', 'fonts/jakarta.woff2', 'logo.svg', 'logo-oscuro.svg', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())) });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())) });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // la nube va directo
  // Abre al instante desde la copia guardada (sirve con señal lenta o sin señal) y se actualiza por detrás.
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r }).catch(() => null);
    return hit || (await net) || (await c.match('index.html')) || new Response('Sin conexión', { status: 503 });
  }));
});
