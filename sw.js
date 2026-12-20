const CACHE_PREFIX = 'mayurakshi-hw-';
const CACHE_NAME = 'mayurakshi-hw-v3166';
const LIB_CACHE = 'mayurakshi-hw-libs-v1';
const LIB_CACHE_MAX = 160;
const NAV_TIMEOUT_MS = 3500;

const REQUIRED = [
  './index.html',
  './tailwind.min.css'
];
const OPTIONAL = [
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './birthday-bg.jpg',
  './school-logo.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png'
];

const LIB_ASSETS = [
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'
];

const LIB_HOSTS = new Set([
  'cdn.sheetjs.com',
  'cdn.jsdelivr.net',
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
  'tessdata.projectnaptha.com'
]);

const SWR_LIB_HOSTS = new Set(['fonts.googleapis.com']);

const OFFLINE_HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title><style>body{font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a;text-align:center;padding:24px}.card{max-width:340px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;box-shadow:0 4px 16px rgba(15,23,42,.06)}h1{font-size:20px;margin:0 0 8px}p{font-size:14px;color:#475569;margin:0 0 16px}button{background:#0f294a;color:#fff;border:0;border-radius:10px;padding:10px 18px;font-weight:700;cursor:pointer}</style></head><body><div class="card"><h1>📴 Offline</h1><p>Internet connection nahi hai. Connection aate hi retry karein.</p><button onclick="location.reload()">Retry</button></div></body></html>';

function offlinePageResponse() {
  return new Response(OFFLINE_HTML, {
    status: 503,
    statusText: 'Offline',
    headers: { 'Content-Type': 'text/html; charset=utf-8' }
  });
}

function cleanResponse(res) {
  if (!res || !res.redirected) return res;
  const headers = new Headers(res.headers);
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers
  });
}

function getScopePath() {
  try {
    return new URL((self.registration && self.registration.scope) || './', self.location.href).pathname;
  } catch (_) {
    return '/';
  }
}

const PROTECTED_LIB_URLS = new Set(LIB_ASSETS);

function getProtectedShellUrls() {
  const base = (self.registration && self.registration.scope) || self.location.href;
  const out = new Set();
  [...REQUIRED, ...OPTIONAL].forEach((u) => {
    try { out.add(new URL(u, base).href); } catch (_) {}
  });
  return out;
}

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const protectedShell = cacheName === CACHE_NAME ? getProtectedShellUrls() : null;
    const evictable = keys.filter((k) => {
      if (cacheName === LIB_CACHE && PROTECTED_LIB_URLS.has(k.url)) return false;
      if (protectedShell && protectedShell.has(k.url)) return false;
      return true;
    });
    const excess = evictable.slice(0, Math.max(0, keys.length - maxEntries));
    await Promise.all(excess.map((k) => cache.delete(k)));
  } catch (_) {}
}

self.addEventListener('install', (e) => {
  e.waitUntil(
    Promise.all([
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const grab = async (url) => {
          const res = await fetch(new Request(url, { cache: 'reload' }));
          if (!res.ok || res.type !== 'basic') throw new Error(url + ' -> ' + res.status);
          await cache.put(url, cleanResponse(res));
        };
        await Promise.all(REQUIRED.map(grab));
        await Promise.allSettled(OPTIONAL.map(grab));
      })(),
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
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    Promise.all([
      caches.keys().then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME && k !== LIB_CACHE)
            .map((k) => caches.delete(k))
        )
      ),
      (self.registration && self.registration.navigationPreload
        ? self.registration.navigationPreload.enable().catch(() => {})
        : Promise.resolve()),
      trimCache(LIB_CACHE, LIB_CACHE_MAX)
    ]).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (e.request.headers && e.request.headers.has('range')) return;

  const reqUrl = new URL(e.request.url);

  if (reqUrl.origin !== self.location.origin) {
    if (!LIB_HOSTS.has(reqUrl.hostname)) return;
    const isSwr = SWR_LIB_HOSTS.has(reqUrl.hostname);

    e.respondWith(
      caches.open(LIB_CACHE).then((cache) =>
        cache.match(e.request).then((cached) => {
          const doNetFetch = () =>
            fetch(e.request)
              .then((res) => {
                if (res && res.ok && (res.type === 'cors' || res.type === 'basic')) {
                  const copy = res.clone();
                  cache.put(e.request, copy).then(() => trimCache(LIB_CACHE, LIB_CACHE_MAX)).catch(() => {});
                }
                return res;
              })
              .catch(() => null);

          if (cached) {
            if (isSwr && typeof e.waitUntil === 'function') e.waitUntil(doNetFetch());
            return cached;
          }
          return doNetFetch().then((res) => res || new Response('', { status: 503, statusText: 'Offline' }));
        })
      )
    );
    return;
  }

  if (reqUrl.searchParams.has('vcheck') || reqUrl.searchParams.has('refresh')) {
    const sp = getScopePath();
    if (reqUrl.searchParams.has('refresh') && (reqUrl.pathname === sp || reqUrl.pathname === sp + 'index.html')) {
      e.respondWith(
        fetch(reqUrl.href, { cache: 'no-store' }).then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const safe = cleanResponse(res);
            const copy = safe.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {});
            return safe;
          }
          return res;
        }).catch(() =>
          caches.open(CACHE_NAME)
            .then((c) => c.match('./index.html'))
            .then((r) => r || offlinePageResponse())
        )
      );
    }
    return;
  }

  const scopePath = getScopePath();
  const isShellPath = reqUrl.pathname === scopePath || reqUrl.pathname === scopePath + 'index.html';
  const isNav = e.request.mode === 'navigate' || isShellPath;

  if (isNav) {
    const netPromise = Promise.resolve(e.preloadResponse)
      .catch(() => null)
      .then((preloaded) => preloaded || fetch(e.request))
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const safeRes = cleanResponse(res);
          if (isShellPath) {
            const copy = safeRes.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {});
          }
          return safeRes;
        }
        if (res && res.status >= 500) return null;
        return res;
      })
      .catch(() => null);

    if (typeof e.waitUntil === 'function') e.waitUntil(netPromise);

    e.respondWith((async () => {
      if (isShellPath) {
        const activeCache = await caches.open(CACHE_NAME);
        const cached = await activeCache.match('./index.html');
        if (cached) return cleanResponse(cached);
      }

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
        const safeRes = cleanResponse(res);
        const copy = safeRes.clone();
        caches.open(CACHE_NAME).then((c) => c.put(e.request, copy).then(() => trimCache(CACHE_NAME, 80))).catch(() => {});
        return safeRes;
      }
      return res;
    })
    .catch(() => null);

  if (typeof e.waitUntil === 'function') e.waitUntil(netRefresh);

  e.respondWith(
    caches.open(CACHE_NAME).then((c) => c.match(e.request).then((m) => m || c.match(e.request, { ignoreSearch: true }))).then((cached) => {
      if (cached) return cleanResponse(cached);
      return netRefresh.then((res) => res || new Response('', { status: 503, statusText: 'Offline' }));
    })
  );
});
