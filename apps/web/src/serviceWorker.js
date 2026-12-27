/* global self, caches, version, assets */
const prefix = "krikbuzz-shell-";
const cacheName = prefix + version;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    assets.map(path => new Request(path, { cache: "reload" }))
  )).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(fetch(request).catch(() => caches.match("/")));
  } else if (assets.includes(url.pathname)) {
    event.respondWith(caches.match(request).then(hit => hit || fetch(request)));
  }
});

self.addEventListener("push", event => {
  let payload;
  try { payload = event.data?.json(); } catch { /* Use the generic alert. */ }
  event.waitUntil(self.registration.showNotification("Krikbuzz Live", {
    body: payload?.text || "A wicket fell in the demo match.",
    icon: "/icon-192.png",
    tag: "krikbuzz-wicket"
  }));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clients => {
    const match = clients.find(client => new URL(client.url).pathname === "/");
    return match ? match.focus() : self.clients.openWindow("/#live");
  }));
});
