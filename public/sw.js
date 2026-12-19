// Offline-first Service Worker for Budget Tracker & Quick Capture PWA.
// Active on HTTPS (e.g. GitHub Pages / Cloudflare Pages) and localhost.
// Also handles Android PWA POST multipart/form-data Web Share Target (text + receipt images/screenshots).
const CACHE_NAME = 'budget-tracker-shell-v6';
const SHARE_DB_NAME = 'budgetTrackerShareStaging';
const SHARE_STORE_NAME = 'shares';

function openShareDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(SHARE_STORE_NAME)) {
        req.result.createObjectStore(SHARE_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function stageSharedPayload(record) {
  const db = await openShareDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(SHARE_STORE_NAME, 'readwrite');
    const req = tx.objectStore(SHARE_STORE_NAME).put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(['./', './capture.html', './capture-manifest.webmanifest', './favicon.svg', './apple-touch-icon.png']))
      .catch(() => undefined),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Handle Android PWA POST Web Share Target (screenshots, receipt photos, shared emails/text)
  if (req.method === 'POST' && url.pathname.endsWith('/capture.html')) {
    event.respondWith(
      (async () => {
        try {
          const formData = await req.formData();
          const title = String(formData.get('share_title') || '').trim();
          const text = String(formData.get('share_text') || '').trim();
          const sharedUrl = String(formData.get('share_url') || '').trim();
          const rawFiles = [
            ...formData.getAll('receipt_images'),
            ...formData.getAll('receipt_documents'),
          ].filter((f) => f instanceof File && f.size > 0);

          const images = [];
          const files = [];
          for (const file of rawFiles) {
            const buf = await file.arrayBuffer();
            const lowerName = (file.name || '').toLowerCase();
            const mime = (file.type || '').toLowerCase();
            const isImage =
              mime.startsWith('image/') ||
              /\.(?:png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(lowerName);
            if (isImage) {
              images.push({
                name: file.name || 'shared-receipt.jpg',
                type: file.type || 'image/jpeg',
                bytes: buf,
              });
            } else {
              files.push({
                name: file.name || 'shared-document',
                type: file.type || 'application/octet-stream',
                bytes: buf,
              });
            }
          }

          await stageSharedPayload({
            id: `share_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
            createdAt: new Date().toISOString(),
            title,
            text,
            url: sharedUrl,
            images,
            files,
          });
        } catch (err) {
          console.warn('SW share_target staging failed:', err);
        }
        return Response.redirect(new URL('./capture.html?shared=1', self.location.href).toString(), 303);
      })(),
    );
    return;
  }

  if (req.method !== 'GET') return;
  if (url.pathname.startsWith('/__')) return;

  // Navigation requests: network-first with instant cache fallback when offline
  if (req.mode === 'navigate') {
    const isCapture = url.pathname.endsWith('/capture.html');
    const cacheKey = isCapture ? './capture.html' : './';
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy));
          }
          return res;
        })
        .catch(() => caches.match(cacheKey).then((hit) => hit || caches.match('./'))),
    );
    return;
  }

  // Static assets (JS/CSS/SVG/WASM): stale-while-revalidate for instant repeat launches
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    }),
  );
});
