const CACHE_NAME = 'mayurakshi-hw-v312';
const NAV_TIMEOUT_MS = 3500;
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './birthday-bg.jpg',
  './school-logo.png'
];

const OFFLINE_HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a;text-align:center;padding:24px}.card{max-width:340px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;box-shadow:0 4px 16px rgba(15,23,42,.06)}h1{font-size:20px;margin:0 0 8px}p{font-size:14px;color:#475569;margin:0 0 16px}button{background:#0f294a;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:700;cursor:pointer}</style></head><body><div class="card"><h1>📴 Offline</h1><p>Internet connection nahi hai. Connection aate hi retry karein.</p><button onclick="location.reload()">Retry</button></div></body></html>';

function offlinePageResponse() {
  return new Response(OFFLINE_HTML, {
    status: 503,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  });
}

function getScopePath() {
  try {
    return new URL((self.registration && self.registration.scope) || './', self.location.href).pathname;
  } catch (_) {
    return '/';
  }
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        ASSETS.map((url) =>
          fetch(new Request(url, { cache: 'reload' }))
            .then((res) => (res && res.ok && res.type === 'basic' ? cache.put(url, res) : null))
            .catch(() => {})
        )
      )
    )
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const reqUrl = new URL(e.request.url);
  if (reqUrl.origin !== self.location.origin) return;
  if (reqUrl.searchParams.has('vcheck')) return;

  const scopePath = getScopePath();
  const isNav = e.request.mode === 'navigate' || reqUrl.pathname === scopePath || reqUrl.pathname === scopePath + 'index.html';
  if (isNav) {
    const netPromise = fetch(e.request)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {});
          return res;
        }
        if (res && res.status >= 500) return null;
        return res;
      })
      .catch(() => null);

    if (typeof e.waitUntil === 'function') e.waitUntil(netPromise);

    e.respondWith((async () => {
      const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve('TIMEOUT'), NAV_TIMEOUT_MS));
      const first = await Promise.race([netPromise, timeoutPromise]);

      if (first && first !== 'TIMEOUT') return first;
      const cached = await caches.match('./index.html');
      if (cached) return cached;

      const awaited = first === 'TIMEOUT' ? await netPromise : null;
      return awaited || offlinePageResponse();
    })());
    return;
  }

  const netRefresh = fetch(e.request)
    .then((res) => {
      if (res && res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(e.request, copy)).catch(() => {});
      }
      return res;
    })
    .catch(() => null);

  if (typeof e.waitUntil === 'function') e.waitUntil(netRefresh);

  e.respondWith(
    caches.match(e.request).then((cached) => {
      if (cached) return cached;
      return netRefresh.then((res) => res || new Response('', { status: 503, statusText: 'Offline' }));
    })
  );
});
