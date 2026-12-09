const VERSION = 'v2';
const APP_SHELL_CACHE = `cinescape-shell-${VERSION}`;
const IMAGE_CACHE = `cinescape-images-${VERSION}`;

const SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_SHELL_CACHE).then(async (cache) => {
      for (const url of SHELL_URLS) {
        try {
          await cache.add(url);
        } catch (err) {
          console.warn(`Failed to cache ${url}`, err);
        }
      }
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== APP_SHELL_CACHE && key !== IMAGE_CACHE) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

function isNavigationRequest(request) {
  return request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html');
}

function isImageRequest(request) {
  const url = new URL(request.url);
  return url.hostname === 'image.tmdb.org';
}

// A response body can be read only once. Clone it right away and keep the
// cache write in a guarded promise, so a failed clone never becomes an
// uncaught error in the console.
function cacheResponse(cacheName, request, response) {
  if (!response) return;
  try {
    if (response.bodyUsed || !response.body) return;
    const copy = response.clone();
    caches.open(cacheName)
      .then((cache) => cache.put(request, copy))
      .catch(() => {});
  } catch {
    // Response cannot be cloned (body already used) — skip caching it.
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (isNavigationRequest(request)) {
    event.respondWith(
      fetch(request)
        .then((res) => {
          cacheResponse(APP_SHELL_CACHE, request, res);
          return res;
        })
        .catch(() => {
          return caches.match('/index.html').then((cached) => cached || new Response('Offline', { status: 200 }));
        })
    );
    return;
  }

  if (isImageRequest(request)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((res) => {
          cacheResponse(IMAGE_CACHE, request, res);
          return res;
        });
      })
    );
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fetchPromise = fetch(request).then((networkRes) => {
          cacheResponse(APP_SHELL_CACHE, request, networkRes);
          return networkRes;
        }).catch(() => undefined);
        return cached || fetchPromise;
      })
    );
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-watchlist') {
    event.waitUntil(notifyClientsToFlush());
  }
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'WATCHLIST_FLUSH') {
    event.waitUntil(notifyClientsToFlush());
  }
});

async function notifyClientsToFlush() {
  const clients = await self.clients.matchAll({ type: 'window' });
  for (const client of clients) {
    client.postMessage({ type: 'FLUSH_WATCHLIST_QUEUE' });
  }
}
