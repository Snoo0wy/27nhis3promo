// 27상nhis3급준비 Service Worker (오프라인 실행 및 홈 화면 앱 지원)
const APP_CACHE = "nhis-27h1-app-v6";
const RUNTIME_CACHE = "nhis-27h1-runtime-v1";

const PRECACHE_URLS = [
  "./",
  "./index.html",
  "./flashcards.html",
  "./manifest.webmanifest",
  "./shared-library.json",
  "./icons/favicon-32.png",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(APP_CACHE)
      .then(cache =>
        cache.addAll(PRECACHE_URLS.map(url => new Request(url, { cache: "reload" })))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key !== APP_CACHE && key !== RUNTIME_CACHE)
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // 1) 페이지 이동(HTML): 네트워크 우선 -> 오프라인 시 캐시된 index.html 사용
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(APP_CACHE).then(cache => cache.put("./index.html", copy));
          }
          return res;
        })
        .catch(async () => {
          const scopeIndex = new URL("./index.html", self.registration.scope).href;
          return (
            (await caches.match(req)) ||
            (await caches.match(scopeIndex)) ||
            (await caches.match("./index.html")) ||
            (await caches.match("./"))
          );
        })
    );
    return;
  }

  // 2) pdf.js CDN (온라인에서 1회 로드 후 오프라인에서도 재사용)
  if (url.hostname === "cdnjs.cloudflare.com") {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async cache => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res && (res.ok || res.type === "opaque")) {
          cache.put(req, res.clone());
        }
        return res;
      })
    );
    return;
  }

  // 3) 같은 출처 정적 자산(아이콘, manifest 등): 캐시 우선 + 백그라운드 갱신
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.open(APP_CACHE).then(async cache => {
        const cached = await cache.match(req);
        const fetchPromise = fetch(req)
          .then(res => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});
