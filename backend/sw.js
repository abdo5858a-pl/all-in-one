// الموقع بيفتح من غير نت بآخر نسخة اتحملت. الشبكة الأول دايمًا عشان التحديثات توصل على طول.
const CACHE = 'aio-__VERSION__', FILES = __FILES__;
addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('aio-') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url), own = u.origin === location.origin, font = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);
  if (r.method !== 'GET' || !(own || font)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = () => c.match(r, { ignoreSearch: own }).then(x => x || (r.mode === 'navigate' ? c.match('./') : undefined));
    // الصور والخطوط ما بتتغيرش، فمن المحفوظ على طول
    if (font || /\/(img|shots|icons|logo)\//.test(u.pathname)) { const x = await hit(); if (x) return x; }
    try { const x = await fetch(r.mode === 'navigate' || font ? r : new Request(r, { cache: 'no-cache' })); if (x.ok || x.type === 'opaque') c.put(r, x.clone()); return x; }
    catch (err) { const x = await hit(); if (x) return x; throw err; }
  })());
});
