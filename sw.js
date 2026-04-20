const CACHE_NAME = 'lampcontrolpwa-v1'
const APP_SCOPE = new URL(self.registration.scope)
const APP_SHELL_URL = new URL('./', APP_SCOPE).toString()
const CORE_ASSETS = [
  APP_SHELL_URL,
  new URL('./manifest.webmanifest', APP_SCOPE).toString(),
  new URL('./icon-192.png', APP_SCOPE).toString(),
  new URL('./icon-512.png', APP_SCOPE).toString(),
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return
  }

  const requestURL = new URL(event.request.url)
  if (requestURL.origin !== self.location.origin || !requestURL.pathname.startsWith(APP_SCOPE.pathname)) {
    return
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) {
        return cached
      }

      return fetch(event.request)
        .then((response) => {
          const copy = response.clone()
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, copy)
          })
          return response
        })
        .catch(() => caches.match(APP_SHELL_URL))
    }),
  )
})
