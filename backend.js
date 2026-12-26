/* طبقة البيانات: كل حاجة على جهاز الزائر (localStorage و IndexedDB)، من غير سيرفر.
   الحسابات والطلبات على الجهاز بس. كود الاشتراك هو اللي بينتقل بين جهاز صاحب التطبيق وجهاز البايع */
const blank = () => ({ listings: [], orders: [], convs: [], msgs: [], reports: [], reviews: [], codes: [], settings: { shipNear: SHIP_NEAR, shipFar: SHIP_FAR }, stats: null });
const photosOf = p => p.photos?.length ? p.photos : p.photo ? [p.photo] : [];   // أول صورة هي الرئيسية
const NEXT = { placed: 'confirmed', confirmed: 'shipped', shipped: 'delivered' };
const sellerKey = (id, name) => id === 'shop' ? 'shop|' + name : id;   // البايعين التجريبيين كلهم حساب واحد بأسماء مختلفة
const makeId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fail = code => { throw Object.assign(new Error(code), { code }); };

/* ---------- تشفير: كلمة السر، ومفتاح صاحب التطبيق، وأكواد الاشتراك ---------- */
const bytes = s => new TextEncoder().encode(s);
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // من غير الحروف المتشابهة
const randomText = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => LETTERS[b % 32]).join('');
const userKey = name => name.normalize('NFKC').toLowerCase();
const cleanAcc = s => String(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const showAcc = id => id.replace(/^(.{4})(.{4})/, '$1-$2-');
const hashPass = async (pass, salt) => b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 210000 }, await crypto.subtle.importKey('raw', bytes(pass), 'PBKDF2', false, ['deriveBits']), 256));
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, ECS = { name: 'ECDSA', hash: 'SHA-256' };
// الكود: رقم الحساب.الأيام.وقت الإصدار بالدقيقة.رقم عشوائي.التوقيع. التوقيع على اسم المستخدم كمان، فما ينفعش لحد تاني
async function signCode(owner, acc, name) {
  const aes = await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', bytes('aio-sign|' + owner)), 'AES-GCM', false, ['decrypt']);
  const d = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(SIGN.iv) }, aes, unb64(SIGN.box)));
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: SIGN.x, y: SIGN.y, d }, EC, false, ['sign']);
  const body = [acc, SUB.days, Math.floor(Date.now() / 6e4).toString(36), randomText(6)].join('.');
  return body + '.' + b64(await crypto.subtle.sign(ECS, key, bytes(body + '|' + userKey(name))));
}
async function readCode(code, me) {
  const m = /^(([A-Z0-9]{10})\.(\d+)\.([a-z0-9]+)\.([A-Z0-9]{6}))\.([\w-]{86})$/.exec(code.replace(/[^\w.-]/g, '')); if (!m) fail('code_bad');
  if (m[2] !== me.id) fail('code_other');
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: SIGN.x, y: SIGN.y }, EC, false, ['verify']);
  if (!await crypto.subtle.verify(ECS, key, unb64(m[6]), bytes(m[1] + '|' + userKey(me.name)))) fail('code_bad');
  if (Date.now() / 6e4 - parseInt(m[4], 36) > 7 * 1440) fail('code_old');
  return { days: Number(m[3]), nonce: m[5] };
}

/* ---------- الصور: بتتحفظ في متصفح الزائر (IndexedDB) ---------- */
async function localPhotos(used) {
  const db = await new Promise((ok, no) => { const r = indexedDB.open('aio', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = no; });
  const run = f => new Promise((ok, no) => { const tx = db.transaction('photos', 'readwrite'); f(tx.objectStore('photos')); tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error); });
  const urls = new Map();
  await run(st => {
    st.openCursor().onsuccess = e => {
      const c = e.target.result; if (!c) return;
      // صورة اترفعت من أكتر من يوم وما اتنشرتش مع منتج
      if (!used.has(c.key) && Date.now() - c.value.at > 864e5) c.delete(); else urls.set(c.key, URL.createObjectURL(new Blob([c.value.bytes], { type: 'image/jpeg' })));
      c.continue();
    };
  });
  return {
    url: id => urls.get(id),
    upload: async blob => { const id = makeId('ph'), bytes = await blob.arrayBuffer(); await run(st => st.put({ bytes, at: Date.now() }, id)); urls.set(id, URL.createObjectURL(blob)); return { id }; }
  };
}

/* ---------- إعدادات الاشتراك: ملفات مترقّمة في المستودع، وكل تغيير بيضيف ملف جديد ---------- */
const needsSub = role => SUB.who === 'all' || SUB.who === role;   // role: sellers أو buyers
function useSettings(s) {
  if (/^\d{8,15}$/.test(s?.whatsapp) || s?.whatsapp === '') SUB.whatsapp = s.whatsapp;
  if (s?.price >= 0) SUB.price = Math.floor(s.price);
  if (s?.days >= 1 && s.days <= 366) SUB.days = Math.floor(s.days);
  if (['sellers', 'buyers', 'all', 'none'].includes(s?.who)) SUB.who = s.who;
}
// بنكمّل من آخر رقم الجهاز شافه، لحد أول رقم مش موجود
async function latestSettings(from) {
  let n = Math.max(0, from - 1), last = null;
  for (;;) {
    const r = await fetch(`settings/${n + 1}.json`, { cache: 'no-cache' }); if (!r.ok) break;
    n++; try { last = await r.json(); } catch { }
  }
  return { n, last };
}

/* ---------- الحسابات والبيانات ---------- */
async function localBackend(onChange) {
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem('aio.' + k)) ?? d; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem('aio.' + k, JSON.stringify(v)); } catch { } };
  const fresh = () => ({ ...blank(), users: [], over: {}, v: 3 });
  // صفحة صاحب التطبيق بتظهر على الجهاز اللي اتفتح عليه الرابط الخاص بس. من غير سيرفر ده إخفاء، لكن توليد الأكواد محتاج المفتاح فعلًا
  const opens = async key => { try { return hex(await crypto.subtle.digest('SHA-256', bytes(key))) === OWNER_HASH; } catch { return false; } };
  const admin = async () => { ownerKey = await opens(read('owner', '')) ? read('owner', '') : ''; };
  let ownerKey = '', raw = { ...fresh(), v: 0, ...read('market', { v: 3 }) };
  await admin();
  if (raw.v !== 3) {   // بيانات من أيام رسوم الـ 2%: كل اللي اتعمل على الجهاز بيتسجل لأول حساب يتعمل عليه
    raw.listings.forEach(p => { p.sellerId = 'me'; });
    raw.orders.forEach(o => { if (o.buyer === 'owner' || (o.buyer === 'shop' && o.seller === 'shop')) o.buyer = 'me'; if (o.status === 'fee') { o.status = 'placed'; o.at = Date.now(); } });
    raw.settings = { shipNear: raw.settings.shipNear, shipFar: raw.settings.shipFar }; delete raw.pays; raw.v = 3;
  }
  let me = raw.users.find(u => u.id === read('user', '')) || null;
  // المتصفح ممكن يمنع التخزين (تصفح خاص مثلًا)، ساعتها بيفضل اختيار الأشكال الجاهزة بس
  const photos = await localPhotos(new Set([...raw.listings, ...Object.values(raw.over), ...raw.orders.flatMap(o => o.items)].flatMap(photosOf))).catch(() => null);
  const active = id => id === 'shop' || !needsSub('sellers') || (raw.users.find(u => u.id === id)?.end || 0) > Date.now();
  // on: المنتج بيظهر للناس طول ما اشتراك البايع شغال
  const everything = () => [...raw.listings, ...PRODUCTS.map(p => ({ ...p, sellerId: 'shop', at: 0, ...raw.over[p.id] }))].map(p => ({ ...p, on: active(p.sellerId) }));
  const patch = (id, f) => { const i = raw.listings.findIndex(p => p.id === id); if (i >= 0) raw.listings[i] = { ...raw.listings[i], ...f }; else raw.over[id] = { ...raw.over[id], ...f }; };
  const total = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const shown = p => !p.gone && !p.paused && !p.blocked && p.on;
  const view = () => {
    const { users, ...rest } = raw, mineOr = (...ids) => !!me && ids.includes(me.id);
    const convs = raw.convs.filter(c => mineOr(c.buyer, c.seller));
    return { ...rest, listings: everything().filter(p => shown(p) || (!p.gone && (ownerKey || mineOr(p.sellerId)))), orders: raw.orders.filter(o => mineOr(o.buyer, o.seller)), convs, msgs: raw.msgs.filter(m => convs.some(c => c.id === m.conv)), codes: ownerKey ? raw.codes : [], reports: ownerKey ? raw.reports.filter(r => r.open) : [],
      stats: ownerKey ? { users: users.length, listings: everything().filter(shown).length, orders: raw.orders.filter(o => o.status !== 'cancelled').length, delivered: total(raw.orders.filter(o => o.status === 'delivered'), o => o.total - o.ship), income: total(raw.codes, c => c.paid), codes: raw.codes.length } : null };
  };
  // كل تعديل بيتحفظ الأول، ولو الحفظ فشل بيرجع زي ما كان
  const change = async f => { const before = structuredClone(raw); try { const r = f(); localStorage.setItem('aio.market', JSON.stringify(raw)); onChange(); return r; } catch (e) { raw = before; if (me) me = raw.users.find(u => u.id === me.id) || null; onChange(); throw e; } };
  const enter = u => { me = u; write('user', u ? u.id : ''); onChange(); };
  const seen = read('sub', { n: 0 }); useSettings(seen.last);
  const loadSettings = async () => {
    try { const { n, last } = await latestSettings(seen.n); if (n && last) { seen.n = n; seen.last = last; write('sub', seen); useSettings(last); onChange(); } } catch { }
    return seen.n;
  };
  const api = {
    loadSettings, canUpload: !!photos, maxPhotos: 6,
    get me() { return me && { id: me.id, name: me.name, end: me.end || 0 }; }, get admin() { return !!ownerKey; }, get data() { return view(); },
    async signUp(name, pass) {
      if (raw.users.some(u => userKey(u.name) === userKey(name))) fail('user_taken');
      const salt = b64(crypto.getRandomValues(new Uint8Array(16))), hash = await hashPass(pass, salt), id = randomText(10), old = x => x === 'me' ? id : x;
      await change(() => {
        raw.users.push({ id, name, salt, hash, end: 0, used: [], at: Date.now() });
        raw.listings.forEach(p => { p.sellerId = old(p.sellerId); }); raw.orders.forEach(o => { o.buyer = old(o.buyer); o.seller = old(o.seller); });
        raw.convs.forEach(c => { c.buyer = old(c.buyer); c.seller = old(c.seller); }); raw.msgs.forEach(m => { m.from = old(m.from); });
      });
      enter(raw.users.find(u => u.id === id));
    },
    async signIn(name, pass) {
      const u = raw.users.find(u => userKey(u.name) === userKey(name));
      if (!u || await hashPass(pass, u.salt) !== u.hash) fail('bad_login');
      enter(u);
    },
    signOut() { enter(null); },
    async unlock(key) { if (await opens(key)) { write('owner', key); ownerKey = key; onChange(); } return !!ownerKey; },
    lock() { ownerKey = ''; write('owner', ''); onChange(); },
    async makeCode(acc, name, paid) {
      if (!ownerKey) fail('not_allowed');
      const code = await signCode(ownerKey, acc, name);
      await change(() => { raw.codes.unshift({ id: makeId('k'), code, acc, name, paid, at: Date.now() }); });
      return code;
    },
    async redeem(code) {
      const { days, nonce } = await readCode(code, me);
      if (me.used.includes(nonce)) fail('code_used');
      return change(() => { me = raw.users.find(u => u.id === me.id); me.end = Math.max(Date.now(), me.end || 0) + days * 864e5; me.used.push(nonce); return me.end; });
    },
    photoUrl: id => photos?.url(id) || 'img/package.webp',
    upload: async blob => (await photos.upload(blob)).id,
    saveListing: p => change(() => {
      const { on, ...row } = p;
      if (p.id) { patch(p.id, row); return p.id; }
      if (!active(me.id)) fail('no_sub');
      const id = makeId('u'); raw.listings.unshift({ ...row, id, sellerId: me.id, at: Date.now() }); return id;
    }),
    removeListing: id => change(() => patch(id, { gone: true })),
    restoreListing: id => change(() => patch(id, { gone: false })),
    placeOrder: (form, lines) => change(() => {
      if (needsSub('buyers') && !(me.end > Date.now())) fail('no_sub');
      const groups = {}, ids = [];
      for (const { p, qty } of lines) { if (p.stock < qty || p.sellerId === me.id) fail('unavailable'); (groups[p.sellerId === 'shop' ? 'shop|' + p.seller : p.sellerId] ||= []).push({ p, qty }); }
      for (const g of Object.values(groups)) {
        const sub = g.reduce((s, l) => s + l.p.price * l.qty, 0), ship = NEAR.includes(form.gov) ? raw.settings.shipNear : raw.settings.shipFar, id = makeId('o');
        raw.orders.unshift({ ...form, id, at: Date.now(), status: 'placed', buyer: me.id, seller: g[0].p.sellerId, sellerName: g[0].p.seller, ship, total: sub + ship, items: g.map(({ p, qty }) => ({ id: p.id, name: p.name, price: p.price, qty, img: p.img, photo: p.photo || '', cat: p.cat })) });
        g.forEach(({ p, qty }) => patch(p.id, { stock: p.stock - qty })); ids.push(id);
      }
      return ids;
    }),
    setStatus: (id, status) => change(() => {
      const o = raw.orders.find(o => o.id === id), seller = o.seller === me.id;
      if (!(status === 'cancelled' ? o.status === 'placed' || (seller && o.status === 'confirmed') : (seller && NEXT[o.status] === status) || (o.buyer === me.id && o.status === 'shipped' && status === 'delivered'))) fail('not_allowed');
      o.status = status;
      if (status === 'cancelled') for (const i of o.items) { const p = everything().find(p => p.id === i.id); if (p) patch(p.id, { stock: p.stock + i.qty }); }
    }),
    // تقييم طلب اتسلّم: صف لكل منتج وصف للبايع (من غير listing). التقييم التاني لنفس الطلب بيحل محل الأول
    rate: (id, rows) => change(() => {
      const o = raw.orders.find(o => o.id === id);
      if (o?.buyer !== me.id || o.status !== 'delivered') fail('not_allowed');
      raw.reviews = [...rows.map(r => ({ id: makeId('v'), order: id, listing: r.listing, seller: sellerKey(o.seller, o.sellerName), name: o.name.trim().split(/\s+/)[0], stars: Math.min(5, Math.max(1, r.stars)), text: r.text.slice(0, 400), at: Date.now() })), ...raw.reviews.filter(r => r.order !== id)];
    }),
    removeReview: id => change(() => { if (!ownerKey) fail('not_allowed'); raw.reviews = raw.reviews.filter(r => r.id !== id); }),
    openConv: async p => raw.convs.find(c => c.listing === p.id && c.buyer === me.id)?.id || change(() => { const id = makeId('c'); raw.convs.unshift({ id, listing: p.id, listingName: p.name, buyer: me.id, seller: p.sellerId, buyerName: me.name, sellerName: p.seller, at: Date.now() }); return id; }),
    send: (conv, text) => change(() => {
      raw.msgs.push({ id: makeId('m'), conv, from: me.id, text, at: Date.now(), read: false });
      const other = raw.convs.find(c => c.id === conv)?.seller;
      if (other === 'shop' && !raw.msgs.some(m => m.conv === conv && m.from === other)) raw.msgs.push({ id: makeId('m'), conv, from: other, text: 'رد تلقائي: رسالتك وصلت. البايع ده مثال للعرض، فمفيش حد هيرد هنا.', auto: true, at: Date.now(), read: false });
    }),
    markRead: conv => change(() => { raw.msgs.forEach(m => { if (m.conv === conv && m.from !== me.id) m.read = true; }); }),
    report: (p, reason) => change(() => { raw.reports.unshift({ id: makeId('b'), listing: p.id, listingName: p.name, reason, open: true, at: Date.now() }); }),
    block: (id, on) => change(() => { patch(id, { blocked: on }); raw.reports.forEach(r => { if (r.listing === id) r.open = false; }); }),
    saveSettings: s => change(() => { raw.settings = s; })
  };
  // البايعين اللي في العرض أمثلة، فطلباتهم بتتأكد بعد دقيقة وتطلع في الطريق بعد 3 دقايق
  const move = () => {
    const due = raw.orders.map(o => [o, Date.now() - o.at]).filter(([o, age]) => o.seller === 'shop' && ((o.status === 'placed' && age > 6e4) || (o.status === 'confirmed' && age > 18e4)));
    if (due.length) change(() => due.forEach(([o, age]) => { o.status = age > 18e4 ? 'shipped' : 'confirmed'; })).catch(() => { });
  };
  setTimeout(loadSettings); setTimeout(move); setInterval(move, 1e4);
  return api;
}
