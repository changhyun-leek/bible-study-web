// 이름을 올리면 activate가 옛 캐시를 지운다. 해시 없는 파일은 네트워크를 먼저 보므로
// 아퀴나스 본문 같은 자료만 바뀐 배포에서는 올리지 않아도 새 내용이 나온다.
const CACHE_NAME = 'bible-study-web-v18';
const APP_SHELL = ['./', './manifest.webmanifest', './icon.svg'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('bible-study-web-') && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// 내용이 바뀌면 주소도 바뀌는 파일(vite가 이름에 해시를 붙인다)과 바뀌지 않는 PDF 글꼴만 캐시를 먼저 쓴다.
const isImmutable = url => /\/(assets|pdfjs)\//.test(url.pathname);

// 응답 본문은 한 번만 읽을 수 있으므로, 화면에 돌려주기 전에 그 자리에서 복제한다.
function saveCopy(event, key, response) {
  if (!response.ok) return;
  const copy = response.clone();
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(key, copy)).catch(() => {}));
}

async function networkFirst(event, key) {
  let response;
  try {
    response = await fetch(event.request);
  } catch (error) {
    const cached = await caches.match(key);
    if (cached) return cached;
    throw error;
  }
  if (response.status >= 500) return (await caches.match(key)) || response;
  saveCopy(event, key, response);
  return response;
}

async function cacheFirst(event) {
  const cached = await caches.match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  saveCopy(event, event.request, response);
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (isImmutable(url)) { event.respondWith(cacheFirst(event)); return; }

  // 아퀴나스 서재는 iframe으로 열려 이것도 navigate 요청이다. 앱 첫 화면('./')에는 앱 주소만 저장해야
  // 오프라인에서 앱 대신 아퀴나스 본문이 열리지 않는다. 나머지는 물음표 뒤를 뗀 자기 주소로 저장한다.
  const root = new URL('./', self.location.href).pathname;
  const isApp = url.pathname === root || url.pathname === `${root}index.html`;
  event.respondWith(networkFirst(event, isApp ? './' : url.origin + url.pathname));
});
