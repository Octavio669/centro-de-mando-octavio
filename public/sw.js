const CACHE_NAME = "cm-octavio-cache-v8";
const PRECACHE_URLS = ["/", "/index.html", "/manifest.json", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  const isHtml = req.mode === "navigate" || url.pathname === "/" || url.pathname.endsWith(".html");
  const networkReq = isHtml ? new Request(req, { cache: "no-cache" }) : req;

  event.respondWith(
    fetch(networkReq)
      .then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match("/index.html")))
  );
});

/* ==================== WEB PUSH NOTIFICATIONS (iOS PWA & DESKTOP) ==================== */
self.addEventListener("push", (event) => {
  let payload = {
    title: "Centro de Mando — Octavio",
    body: "Tienes un recordatorio programado.",
    icon: "/icon.svg",
    badge: "/icon.svg",
    tag: "cm-octavio-push",
    url: "/"
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    } catch {
      const txt = event.data.text();
      if (txt) payload.body = txt;
    }
  }

  const options = {
    body: payload.body || "Tienes un recordatorio programado.",
    icon: payload.icon || "/icon.svg",
    badge: payload.badge || "/icon.svg",
    vibrate: [180, 70, 180],
    tag: payload.tag || "cm-octavio-push",
    renotify: true,
    requireInteraction: false,
    data: {
      url: payload.url || "/",
      reminderId: payload.reminderId || null
    }
  };

  event.waitUntil(
    self.registration.showNotification(payload.title || "Centro de Mando — Octavio", options)
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification && event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && new URL(client.url).origin === self.location.origin && "focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
