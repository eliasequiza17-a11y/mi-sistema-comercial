
const CACHE_NAME = "mi-sistema-comercial-v1";

const APP_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./seguimiento.css",
  "./auth.css",
  "./script.js",
  "./seguimiento.js",
  "./supabase.js",
  "./cloud-sync.js",
  "./manifest.webmanifest",
  "./icon.svg"
];

// Instalación: guardamos los archivos principales.
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(APP_FILES);
    })
  );

  self.skipWaiting();
});

// Activación: eliminamos cachés antiguas.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
    })
  );

  self.clients.claim();
});

// Navegación: primero intentamos obtener la página de internet.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  // No interceptamos servicios externos como Supabase.
  if (url.origin !== self.location.origin) return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put("./index.html", copy);
          });
          return response;
        })
        .catch(async () => {
          return (
            await caches.match(event.request) ||
            await caches.match("./index.html")
          );
        })
    );

    return;
  }

  // Archivos locales: primero usamos la copia guardada.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;

      return fetch(event.request);
    })
  );
});
