const CACHE_PREFIX = 'mayurakshi-hw-';
const CACHE_NAME = 'mayurakshi-hw-v333';
const LIB_CACHE = 'mayurakshi-hw-libs-v1';
const NAV_TIMEOUT_MS = 10000;

const ASSETS = [
  './',
  './index.html',
  './tailwind.min.css',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './birthday-bg.jpg',
  './school-logo.png'
];

const LIB_ASSETS = [
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
];

const LIB_HOSTS = new Set([
  'cdn.sheetjs.com',
  'cdn.jsdelivr.net',
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]);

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
    Promise.all([
      caches.open(CACHE_NAME).then((cache) =>
        Promise.allSettled(
          ASSETS.map((url) =>
            fetch(new Request(url, { cache: 'reload' }))
              .then((res) => (res && res.ok && res.type === 'basic' ? cache.put(url, res) : null))
              .catch(() => {})
          )
        )
      ),
      caches.open(LIB_CACHE).then((cache) =>
        Promise.allSettled(
          LIB_ASSETS.map((url) =>
            cache.match(url).then((existing) => {
              if (existing) return null;
              return fetch(new Request(url, { mode: 'cors' }))
                .then((res) => (res && res.ok && (res.type === 'cors' || res.type === 'basic') ? cache.put(url, res) : null))
                .catch(() => {});
            })
          )
        )
      )
    ])
  );
});

self.addEventListener('message', (e) => {
  if (!e.data) return;
  if (e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (e.data.type === 'CLEAR_APP_CACHE') {
    e.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== LIB_CACHE)
            .map((k) => caches.delete(k))
        )
      )
    );
  }
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME && k !== LIB_CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const reqUrl = new URL(e.request.url);

  if (reqUrl.origin !== self.location.origin) {
    if (!LIB_HOSTS.has(reqUrl.hostname)) return;
    e.respondWith(
      caches.open(LIB_CACHE).then((cache) =>
        cache.match(e.request).then((cached) => {
          if (cached) return cached;
          return fetch(e.request)
            .then((res) => {
              if (res && res.ok && (res.type === 'cors' || res.type === 'basic')) {
                const copy = res.clone();
                const putP = cache.put(e.request, copy).catch(() => {});
                if (typeof e.waitUntil === 'function') e.waitUntil(putP);
              }
              return res;
            })
            .catch(() => new Response('', { status: 503, statusText: 'Offline' }));
        })
      )
    );
    return;
  }

  if (reqUrl.searchParams.has('vcheck')) return;

  const scopePath = getScopePath();
  const isShellPath = reqUrl.pathname === scopePath || reqUrl.pathname === scopePath + 'index.html';
  const isNav = e.request.mode === 'navigate' || isShellPath;

  if (isNav) {
    // Explicit ?refresh= bypass: Network-First so "Update Now" always loads fresh HTML
    if (reqUrl.searchParams.has('refresh')) {
      e.respondWith((async () => {
        try {
          const freshRes = await fetch(new Request('./index.html', { cache: 'reload' }));
          if (freshRes && freshRes.ok && freshRes.type === 'basic') {
            const copy = freshRes.clone();
            const putP = caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {});
            if (typeof e.waitUntil === 'function') e.waitUntil(putP);
            return freshRes;
          }
        } catch (_) {}
        const cache = await caches.open(CACHE_NAME);
        const cached = (await cache.match('./index.html')) || (await caches.match('./index.html'));
        return cached || offlinePageResponse();
      })());
      return;
    }

    const netPromise = fetch(e.request)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          if (isShellPath) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {});
          }
          return res;
        }
        if (res && res.status >= 500) return null;
        return res;
      })
      .catch(() => null);

    if (typeof e.waitUntil === 'function') e.waitUntil(netPromise);

    e.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = (await cache.match('./index.html')) || (await caches.match('./index.html'));
      if (cached) return cached;

      const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve('TIMEOUT'), NAV_TIMEOUT_MS));
      const first = await Promise.race([netPromise, timeoutPromise]);
      if (first && first !== 'TIMEOUT') return first;
      return offlinePageResponse();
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
    caches.open(CACHE_NAME).then((cache) =>
      cache.match(e.request).then((cached) => {
        if (cached) return cached;
        return netRefresh.then((res) => res || caches.match(e.request).then((fb) => fb || new Response('', { status: 503, statusText: 'Offline' })));
      })
    )
  );
});
