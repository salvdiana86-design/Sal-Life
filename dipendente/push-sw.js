// Notifiche ad app chiusa (Web Push): caricato dal service worker generato da vite-plugin-pwa.
self.addEventListener('push', (event) => {
  let msg = { title: 'SAL LIFE', body: '' };
  try { msg = { ...msg, ...event.data.json() }; } catch { /* testo semplice */ }
  const icon = self.registration.scope.includes('/dipendente/') ? 'icon-dip-192.png' : 'icon-pro-192.png';
  event.waitUntil(self.registration.showNotification(msg.title, { body: msg.body, tag: msg.tag, icon, badge: icon, data: { url: msg.tag === 'spesa' ? '#home' : msg.tag === 'fisco' ? '#pianificazione-professione' : '#home' } }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? '#home', self.registration.scope).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { if ('focus' in c) { await c.focus(); if ('navigate' in c) await c.navigate(url).catch(() => undefined); return; } }
    await self.clients.openWindow(url);
  })());
});
