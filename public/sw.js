const CACHE_NAME = 'payku-static-v4';
const PRECACHE_ASSETS = [
  '/api/manifest',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

function isCacheableStaticAsset(requestUrl, request) {
  if (request.method !== 'GET' || requestUrl.origin !== self.location.origin) {
    return false;
  }

  return (
    PRECACHE_ASSETS.includes(requestUrl.pathname) ||
    requestUrl.pathname.startsWith('/_next/static/')
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames
          .filter((name) => name.startsWith('payku-static-') && name !== CACHE_NAME)
          .map((name) => caches.delete(name)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch {}
  const url = typeof payload.url === 'string' && /^\/(?:invoice\/[A-Za-z0-9%_-]+|dashboard\/transactions|produk\/[A-Za-z0-9%_-]+|)$/.test(payload.url)
    ? payload.url
    : '/dashboard/transactions';
  const isCampaign = payload.type === 'promotion';
  const status = payload.status === 'success' ? 'Berhasil' : 'Gagal';
  event.waitUntil((async () => {
    let icon = '/icons/icon-192.png';
    try {
      const response = await fetch('/api/manifest', { cache: 'no-store' });
      if (response.ok) {
        const manifest = await response.json();
        const appIcon = manifest.icons?.find((item) => item.sizes === '192x192');
        if (typeof appIcon?.src === 'string' && appIcon.src.startsWith('/')) icon = appIcon.src;
      }
    } catch {}
    await self.registration.showNotification(
      isCampaign ? String(payload.title || 'Promosi Angkasa Pay') : `Transaksi ${status}`,
      {
        body: isCampaign
          ? String(payload.body || 'Lihat promo terbaru di Angkasa Pay.')
          : `Status transaksi Anda: ${status.toLowerCase()}. Buka aplikasi untuk detail.`,
        icon,
        badge: '/icons/icon.svg',
        data: { url },
      },
    );
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.url || '/dashboard/transactions';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const client = clients.find((item) => new URL(item.url).origin === self.location.origin);
    if (client) return client.navigate(target).then(() => client.focus());
    return self.clients.openWindow(target);
  }));
});

self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url);
  if (!isCacheableStaticAsset(requestUrl, event.request)) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cachedResponse = await cache.match(event.request);
      if (cachedResponse) {
        event.waitUntil(
          fetch(event.request)
            .then((response) => {
              if (response.ok && response.type === 'basic') {
                return cache.put(event.request, response);
              }
              return undefined;
            })
            .catch(() => undefined),
        );
        return cachedResponse;
      }

      const response = await fetch(event.request);
      if (
        response.ok &&
        response.type === 'basic' &&
        response.headers.get('Cache-Control')?.includes('no-store') !== true
      ) {
        await cache.put(event.request, response.clone());
      }
      return response;
    }),
  );
});
