// Offline support. Deliberately simple: when online, always fetch the newest
// files and remember them; when offline (or the network is too slow), use what
// was remembered. There is no version number to bump and nothing to forget,
// because there is no build step to do the bumping. See docs/app-shell/install-and-offline.md.

const CACHE = 'thing-tracker';
const NETWORK_WAIT_MS = 4000;

// Everything the app is made of, so it works offline straight after the first
// visit. tests/app-shell.test.js fails if a file is missing from this list.
const APP_FILES = [
  './',
  './assets/apple-touch-icon.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
  './assets/logo.svg',
  './css/app.css',
  './favicon.ico',
  './index.html',
  './js/backup-format.js',
  './js/backup.js',
  './js/charts.js',
  './js/dates.js',
  './js/dom.js',
  './js/field-types.js',
  './js/icons.js',
  './js/install.js',
  './js/main.js',
  './js/prefs.js',
  './js/router.js',
  './js/stats.js',
  './js/store.js',
  './js/sync-config.js',
  './js/sync-firebase.js',
  './js/sync-plan.js',
  './js/sync.js',
  './js/theme-boot.js',
  './js/ui/feedback.js',
  './js/ui/inputs.js',
  './js/ui/parts.js',
  './js/views/entry.js',
  './js/views/home.js',
  './js/views/more.js',
  './js/views/new-thing.js',
  './js/views/patterns.js',
  './js/views/stat-cards.js',
  './js/views/thing-editor.js',
  './js/views/thing.js',
  './manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(APP_FILES.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Remembering a file must never hold up showing it. The first version waited for the copy to be
// stored before answering the page, so storage that was slow or stuck left the screen blank even
// with a working connection.
function remember(event, response) {
  const copy = response.clone();
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.put(event.request, copy))
      .catch(() => {}),
  );
}

async function fromNetwork(event) {
  // 'no-cache' makes the browser check with the server instead of trusting its own HTTP cache.
  const response = await fetch(event.request, { cache: 'no-cache' });
  if (response.ok) remember(event, response);
  return response;
}

async function fromMemory(request) {
  const cache = await caches.open(CACHE);
  const hit = (await cache.match(request, { ignoreSearch: true })) ?? (request.mode === 'navigate' ? await cache.match('./') : undefined);
  if (!hit) throw new Error('Not remembered');
  return hit;
}

async function respond(event) {
  const network = fromNetwork(event);
  // A page that never loads is worse than a slightly old one: after a few seconds, fall back.
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_WAIT_MS, null));
  try {
    const response = await Promise.race([network, timeout]);
    if (response) return response;
  } catch {
    // Offline: fall through to what is remembered.
  }
  // Whichever answers first: the remembered copy, or the network if it gets there after all.
  return Promise.any([fromMemory(event.request), network]);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(respond(event));
});
