/* Project-scoped service worker for a single-file app.
   Two rules keep several PWAs safe on one origin such as <user>.github.io:
   1. Every cache name is namespaced with this project's own prefix, and activation
      deletes only this project's older caches - never a sibling project's.
   2. Only this project's own successful shell response may replace the cached shell.
      A navigation never overwrites it with another page, a redirect or an error page.
   Copying this file to another app: change PROJECT and VERSION, nothing else. */
const PROJECT = 'realestatecrm';
const VERSION = 'v1';

const PREFIX = 'pwa-' + PROJECT + '-';        /* this project's cache namespace only */
const CACHE  = PREFIX + VERSION;
const SCOPE  = self.registration.scope;       /* https://host/ORBIT/ */
const ROOT   = SCOPE;
const SHELL  = new URL('./index.html', SCOPE).href;
const ASSETS = ["./", "./index.html"];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    /* Only this project's stale caches. A sibling PWA's caches are left alone. */
    await Promise.all(
      keys.filter(k => k.indexOf(PREFIX) === 0 && k !== CACHE).map(k => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

function isShellUrl(href) {
  return href === SHELL || href === ROOT;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   /* other origins: browser default */
  if (url.href.indexOf(SCOPE) !== 0) return;         /* sibling projects: browser default */
  event.respondWith(handle(req, url));
});

async function handle(req, url) {
  const cache = await caches.open(CACHE);

  if (req.mode === 'navigate') {
    try {
      const res = await fetch(req);
      /* Refresh the cached shell only from a successful response for the shell itself. */
      if (res && res.ok && res.type === 'basic' && isShellUrl(url.href)) {
        await cache.put(SHELL, res.clone());
      }
      return res;
    } catch (err) {
      const hit = await cache.match(SHELL);
      if (hit) return hit;
      return new Response('Offline', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
    }
  }

  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') await cache.put(req, res.clone());
    return res;
  } catch (err) {
    return new Response('', {status: 504, statusText: 'Offline'});
  }
}
