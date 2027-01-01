// Service worker: l'app funziona anche offline. Le chiamate a Netto/Supabase e Google non passano mai dalla cache.
const VERSION = 'studio-1.11.0';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/util.js', 'js/store.js', 'js/calc.js', 'js/netto.js', 'js/sync.js', 'js/ui.js', 'js/charts.js', 'js/forms.js', 'js/gcal.js', 'js/gdrive.js', 'js/atlas.js', 'js/registro.js', 'js/gauth.js', 'js/ufficio.js', 'js/io.js', 'js/demo.js',
  'js/views/dashboard.js', 'js/views/progetti.js', 'js/views/attivita.js', 'js/views/economia.js', 'js/views/tempo.js', 'js/views/impostazioni.js', 'js/views/clienti.js', 'js/views/opportunita.js', 'js/views/obiettivi.js', 'js/views/proposte.js', 'js/views/incarichi.js',
  'vendor/supabase.js', 'fonts/inter-latin.woff2', 'fonts/inter-latin-ext.woff2', 'fonts/bricolage-latin.woff2', 'fonts/bricolage-latin-ext.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-64.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('studio-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(new URL('./', self.registration.scope).pathname)) return;
  // prima la rete per la pagina (così gli aggiornamenti arrivano subito), poi la cache
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          const copy = r.clone();
          caches.open(VERSION).then((c) => c.put('index.html', copy));
          return r;
        })
        .catch(() => caches.match('index.html'))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then((hit) => {
      const net = fetch(e.request)
        .then((r) => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(VERSION).then((c) => c.put(e.request, copy));
          }
          return r;
        })
        .catch(() => hit);
      return hit || net;
    })
  );
});
