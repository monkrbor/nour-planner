// Service worker : app utilisable hors connexion + affichage des rappels envoyés par le serveur.
// À changer si une image sans empreinte change (icônes, images du guide) : les copies gardées passent avant le réseau.
const CACHE = 'nour-planner-3';

// Nouveau cache rempli avant de supprimer l'ancien : l'app reste ouvrable hors connexion pendant le changement.
self.addEventListener('install', (e) => e.waitUntil(fetch('/').then((res) => savePage(res, '/')).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);

// Page : réseau d'abord, mais copie gardée après 3 s (réseau faible) ou hors connexion.
// Autres fichiers (noms avec empreinte, jamais modifiés) : copie gardée d'abord, sinon réseau.
// shortcut: les anciennes versions restent dans le cache, quelques Mo par mise en ligne ; les purger si ça grossit.
async function savePage(res, path) {
  if (!res.ok) throw new Error('page indisponible');
  const cache = await caches.open(CACHE);
  // Le script de la page d'abord : une page gardée doit toujours avoir son script, même hors connexion.
  for (const m of (await res.clone().text()).matchAll(/src="(\/_expo\/[^"]+)"/g)) {
    if (!(await cache.match(m[1]))) await cache.add(m[1]);
  }
  await cache.put(path, res);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.mode !== 'navigate') {
    e.respondWith(
      caches.match(e.request).then(
        (hit) => hit || fetch(e.request).then(async (res) => (res.ok && (await caches.open(CACHE)).put(e.request, res.clone()), res)),
      ),
    );
    return;
  }
  const net = fetch(e.request);
  e.waitUntil(net.then((res) => res.ok && savePage(res.clone(), url.pathname)).catch(() => {}));
  e.respondWith(
    caches.match(url.pathname).then((hit) => {
      if (!hit) return net;
      const slow = new Promise((ok) => setTimeout(() => ok(hit), 3000));
      return Promise.race([net.catch(() => hit), slow]);
    }),
  );
});

self.addEventListener('push', (e) => {
  let msg = { title: 'Nour Planner', body: '' };
  try {
    msg = e.data.json();
  } catch {}
  e.waitUntil(self.registration.showNotification(msg.title, { body: msg.body, tag: msg.tag, icon: '/icon-192.png', badge: '/icon-192.png' }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) =>
      list.length ? list[0].focus() : self.clients.openWindow('/'),
    ),
  );
});
