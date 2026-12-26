/* طبقة البيانات: نفس الواجهة لنسختين
   demoBackend: تجربة لزائر واحد بيشتري وبيبيع، والبايعين التانيين أمثلة
   liveBackend: حسابات حقيقية على Supabase */
const blank = () => ({ listings: [], orders: [], convs: [], msgs: [], pays: [], reports: [], reviews: [], settings: { payTo: '', rate: 2, rates: {}, shipNear: SHIP_NEAR, shipFar: SHIP_FAR }, stats: null });
const rateOf = (st, cat) => Math.min(50, Math.max(0, Number(st.rates[cat] ?? st.rate) || 0));
// رسوم النشر على الجزء من السعر اللي لسه ما اتدفعش عنه
const feeDue = (st, p) => p.price <= (p.paidPrice || 0) || !rateOf(st, p.cat) ? 0 : Math.max(1, Math.round((p.price - (p.paidPrice || 0)) * rateOf(st, p.cat) / 100));
// رسوم المشتري على مجموع أسعار المنتجات من غير الشحن
const buyFee = (st, sum) => sum && st.buyRate > 0 ? Math.max(1, Math.round(sum * st.buyRate / 100)) : 0;
const photosOf = p => p.photos?.length ? p.photos : p.photo ? [p.photo] : [];   // أول صورة هي الرئيسية
const isPaid = p => p.price <= (p.paidPrice || 0);
const NEXT = { placed: 'confirmed', confirmed: 'shipped', shipped: 'delivered' };
const sellerKey = (id, name) => id === 'shop' ? 'shop|' + name : id;   // البايعين التجريبيين كلهم حساب واحد بأسماء مختلفة
const makeId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const fail = code => { throw Object.assign(new Error(code), { code }); };

/* ---------- صور النسخة التجريبية: بتتحفظ في متصفح الزائر (IndexedDB) ---------- */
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

/* ---------- النسخة التجريبية ---------- */
async function demoBackend(onChange) {
  const me = { id: 'me', name: 'أنا', admin: false };   // نفس الشخص بيشتري وبيبيع
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem('aio.' + k)) ?? d; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem('aio.' + k, JSON.stringify(v)); } catch { } };
  let raw = { over: {} }, doc = null, assets = null, photos = null, chain = Promise.resolve();
  // صفحة صاحب التطبيق بتظهر على الجهاز اللي اتفتح عليه الرابط الخاص بس. من غير سيرفر ده إخفاء، مش حماية كاملة
  const opens = async key => { try { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].map(b => b.toString(16).padStart(2, '0')).join('') === OWNER_HASH; } catch { return false; } };
  me.admin = await opens(read('owner', ''));
  const DEMO_PAY = 'محفظة تجريبية';
  const fresh = () => { const b = blank(); return { ...b, settings: { ...b.settings, buyRate: 2, payTo: DEMO_PAY }, over: {} }; };
  // بيانات من نسخة العمولة: المنتجات القديمة بتفضل ظاهرة، وتحويلات العمولة مالهاش لازمة
  const upgrade = st => {
    if (st.settings.rates) return { ...st, settings: { buyRate: 2, ...st.settings } };
    const { shipNear, shipFar, payTo } = st.settings;
    return { ...st, settings: { payTo: payTo || DEMO_PAY, rate: 2, buyRate: 2, rates: {}, shipNear, shipFar }, pays: [], listings: st.listings.map(p => ({ ...p, paidPrice: p.price })) };
  };
  // طلبات ومنتجات اتسجلت في أول نسخة من التطبيق
  const oldOrder = o => ({ ...o, buyer: 'me', seller: 'shop', sellerName: 'بايع تجريبي', status: o.status || 'placed' });
  const oldListing = p => ({ ...p, sellerId: 'me', at: 0, paidPrice: p.price });
  raw = fresh();
  try {
    if (!window.claude?.use) throw 0;
    const open = (async () => {
      const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]), uid = db && user && await user.id();
      if (!uid) throw 0;
      const col = await db.collection('data/users/' + uid).get(), main = col.docs.find(d => d.id === 'market');
      if (col.metadata?.fromCache && !main) throw 0;
      const st = main ? upgrade({ ...fresh(), ...structuredClone(main.data()) }) : fresh();
      if (!main) {
        st.orders = col.docs.map(d => d.data()).filter(o => o?.items).map(oldOrder);
        const s = await db.doc('sellers/' + uid).get(); st.listings = (s.exists && s.data().items || []).map(oldListing);
      }
      return { doc: db.doc('data/users/' + uid + '/market'), st };
    })();
    const r = await Promise.race([open, new Promise((_, no) => setTimeout(no, 12000))]);
    doc = r.doc; raw = r.st; claude.use('assets').then(a => { assets = a; api.canUpload = !!a; onChange(); });
  } catch {
    const s = read('market', null);
    raw = s ? upgrade({ ...fresh(), ...s }) : { ...fresh(), orders: read('orders', []).map(oldOrder), listings: read('mine', []).map(oldListing) };
  }
  // المتصفح ممكن يمنع التخزين (تصفح خاص مثلًا)، ساعتها بيفضل اختيار الأشكال الجاهزة بس
  if (!doc) assets = photos = await localPhotos(new Set([...raw.listings, ...Object.values(raw.over), ...raw.orders.flatMap(o => o.items)].flatMap(photosOf))).catch(() => null);
  const save = () => {
    const snap = structuredClone(raw);
    if (!doc) { write('market', snap); return Promise.resolve(); }
    return chain = chain.catch(() => { }).then(() => doc.set(snap));
  };
  const everything = () => [...raw.listings, ...PRODUCTS.map(p => ({ ...p, sellerId: 'shop', at: 0, paidPrice: p.price, ...raw.over[p.id] }))];
  const patch = (id, f) => { const i = raw.listings.findIndex(p => p.id === id); if (i >= 0) raw.listings[i] = { ...raw.listings[i], ...f }; else raw.over[id] = { ...raw.over[id], ...f }; };
  const total = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const view = () => {
    const mineOr = (...ids) => ids.includes(me.id);
    const convs = raw.convs.filter(c => mineOr(c.buyer, c.seller)), sold = raw.orders.filter(o => o.status === 'delivered');
    return { ...raw, listings: everything().filter(p => !p.gone && ((!p.paused && !p.blocked && isPaid(p)) || p.sellerId === me.id || me.admin)), orders: raw.orders.filter(o => mineOr(o.buyer, o.seller)), convs, msgs: raw.msgs.filter(m => convs.some(c => c.id === m.conv)), pays: raw.pays.filter(p => me.admin || p.seller === me.id), reports: me.admin ? raw.reports.filter(r => r.open) : [],
      stats: me.admin ? { users: 1, listings: everything().filter(p => !p.gone && !p.blocked && !p.paused && isPaid(p)).length, orders: raw.orders.filter(o => o.status !== 'cancelled').length, delivered: total(sold, o => o.total - o.ship), collected: total(raw.pays.filter(p => p.status === 'approved'), p => p.amount), waiting: total(raw.pays.filter(p => p.status === 'pending'), p => p.amount) } : null };
  };
  // كل تعديل بيتحفظ الأول، ولو الحفظ فشل بيرجع زي ما كان
  const restock = o => { for (const i of o.items) { const p = everything().find(p => p.id === i.id); if (p) patch(p.id, { stock: p.stock + i.qty }); } };
  const decide = (r, ok) => {
    r.status = ok ? 'approved' : 'rejected';
    // رسوم مشتري: الطلب ما بيوصلش للبايع غير بعد تأكيد التحويل
    if (r.orders) { raw.orders.filter(o => r.orders.includes(o.id) && o.status === 'fee').forEach(o => { if (ok) { o.status = 'placed'; o.since = Date.now(); } else { o.status = 'cancelled'; o.feeBad = true; restock(o); } }); return; }
    const p = everything().find(p => p.id === r.listing); if (ok && p) patch(p.id, { paidPrice: Math.max(p.paidPrice || 0, r.price) });
  };
  // الزائر مالوش صاحب تطبيق يأكدله الرسوم، فبتتأكد لوحدها
  // بيانات من أيام شريط التجربة: اللي اتعمل وإنت "بايع" أو "صاحب التطبيق" بقى بتاعك
  raw.listings.forEach(p => { p.sellerId = 'me'; }); raw.pays.forEach(p => { p.seller = 'me'; });
  raw.orders.forEach(o => { if (o.buyer === 'owner' || (o.buyer === 'shop' && o.seller === 'shop')) o.buyer = 'me'; });
  if (!me.admin) raw.pays.filter(r => r.status === 'pending').forEach(r => decide(r, true));
  const change = async f => { const before = structuredClone(raw); try { const r = f(); await save(); onChange(); return r; } catch (e) { raw = before; onChange(); throw e; } };
  const api = {
    kind: 'demo', saved: doc ? 'account' : 'browser', canUpload: !!photos, maxPhotos: 6,
    get me() { return me; }, get data() { return view(); },
    async unlock(key) { if (await opens(key)) { me.admin = true; write('owner', key); onChange(); } return me.admin; },
    lock() { me.admin = false; write('owner', ''); onChange(); },
    photoUrl: id => !doc ? photos?.url(id) || 'img/package.webp' : /^[\w-]+$/.test(id) ? '/_blob/' + id : 'img/package.webp',
    upload: async blob => (await assets.upload(blob)).id,
    saveListing: p => change(() => {
      const old = p.id && everything().find(x => x.id === p.id), paid = old ? old.paidPrice || 0 : 0;
      if (paid > 0 && (p.cat !== old.cat || p.name !== old.name)) fail('locked');
      const row = { ...p, paidPrice: rateOf(raw.settings, p.cat) ? paid : Math.max(paid, p.price) };
      if (old) { patch(p.id, row); return p.id; }
      const id = makeId('u'); raw.listings.unshift({ ...row, id, sellerId: me.id, at: Date.now() }); return id;
    }),
    removeListing: id => change(() => patch(id, { gone: true })),
    restoreListing: id => change(() => patch(id, { gone: false })),
    placeOrder: ({ ref, ...form }, lines) => change(() => {
      const groups = {}, ids = [], sum = total(lines, l => l.p.price * l.qty), due = buyFee(raw.settings, sum); let left = due;
      if (due && !ref) fail('fee');
      for (const { p, qty } of lines) { if (p.stock < qty || p.sellerId === me.id) fail('unavailable'); (groups[p.sellerId === 'shop' ? 'shop|' + p.seller : p.sellerId] ||= []).push({ p, qty }); }
      const parts = Object.values(groups);
      for (const g of parts) {
        const sub = g.reduce((s, l) => s + l.p.price * l.qty, 0), ship = NEAR.includes(form.gov) ? raw.settings.shipNear : raw.settings.shipFar, id = makeId('o');
        const fee = g === parts.at(-1) ? left : Math.round(due * sub / sum); left -= fee;
        raw.orders.unshift({ ...form, id, at: Date.now(), status: due ? 'fee' : 'placed', fee, feeRef: ref, buyer: me.id, seller: g[0].p.sellerId, sellerName: g[0].p.seller, ship, total: sub + ship, items: g.map(({ p, qty }) => ({ id: p.id, name: p.name, price: p.price, qty, img: p.img, photo: p.photo || '', cat: p.cat })) });
        g.forEach(({ p, qty }) => patch(p.id, { stock: p.stock - qty })); ids.push(id);
      }
      if (due) {
        raw.pays.unshift({ id: makeId('r'), orders: ids, seller: me.id, sellerName: form.name, listing: '', listingName: '', price: sum, amount: due, ref, status: 'pending', at: Date.now() });
        if (!me.admin) decide(raw.pays[0], true);
      }
      return ids;
    }),
    setStatus: (id, status) => change(() => {
      const o = raw.orders.find(o => o.id === id), seller = o.seller === me.id;
      if (!(status === 'cancelled' ? ['fee', 'placed'].includes(o.status) || (seller && o.status === 'confirmed') : (seller && NEXT[o.status] === status) || (o.buyer === me.id && o.status === 'shipped' && status === 'delivered'))) fail('not_allowed');
      o.status = status;
      if (status === 'cancelled') restock(o);
    }),
    // تقييم طلب اتسلّم: صف لكل منتج وصف للبايع (من غير listing). التقييم التاني لنفس الطلب بيحل محل الأول
    rate: (id, rows) => change(() => {
      const o = raw.orders.find(o => o.id === id);
      if (o?.buyer !== me.id || o.status !== 'delivered') fail('not_allowed');
      raw.reviews = [...rows.map(r => ({ id: makeId('v'), order: id, listing: r.listing, seller: sellerKey(o.seller, o.sellerName), name: o.name.trim().split(/\s+/)[0], stars: Math.min(5, Math.max(1, r.stars)), text: r.text.slice(0, 400), at: Date.now() })), ...raw.reviews.filter(r => r.order !== id)];
    }),
    removeReview: id => change(() => { if (!me.admin) fail('not_allowed'); raw.reviews = raw.reviews.filter(r => r.id !== id); }),
    openConv: async p => raw.convs.find(c => c.listing === p.id && c.buyer === me.id)?.id || change(() => { const id = makeId('c'); raw.convs.unshift({ id, listing: p.id, listingName: p.name, buyer: me.id, seller: p.sellerId, buyerName: me.name, sellerName: p.seller, at: Date.now() }); return id; }),
    send: (conv, text) => change(() => { 
      raw.msgs.push({ id: makeId('m'), conv, from: me.id, text, at: Date.now(), read: false });
      const other = raw.convs.find(c => c.id === conv)?.seller;
      if (other !== me.id && !raw.msgs.some(m => m.conv === conv && m.from === other)) raw.msgs.push({ id: makeId('m'), conv, from: other, text: 'رد تلقائي: رسالتك وصلت. البايع ده مثال للعرض، فمفيش حد هيرد هنا.', auto: true, at: Date.now(), read: false });
    }),
    markRead: conv => change(() => { raw.msgs.forEach(m => { if (m.conv === conv && m.from !== me.id) m.read = true; }); }),
    submitFee: (id, ref) => change(() => {
      const p = everything().find(p => p.id === id), amount = feeDue(raw.settings, p);
      if (!amount) fail('nothing_due'); if (raw.pays.some(x => x.listing === id && x.status === 'pending')) fail('pending');
      raw.pays.unshift({ id: makeId('r'), seller: me.id, sellerName: p.seller, listing: id, listingName: p.name, price: p.price, amount, ref, status: 'pending', at: Date.now() });
      if (!me.admin) decide(raw.pays[0], true);
    }),
    decidePay: (id, ok) => change(() => decide(raw.pays.find(p => p.id === id), ok)),
    report: (p, reason) => change(() => { raw.reports.unshift({ id: makeId('b'), listing: p.id, listingName: p.name, reason, open: true, at: Date.now() }); }),
    block: (id, on) => change(() => { patch(id, { blocked: on }); raw.reports.forEach(r => { if (r.listing === id) r.open = false; }); }),
    saveSettings: s => change(() => { raw.settings = s; for (const p of everything()) if (!isPaid(p) && !rateOf(s, p.cat)) patch(p.id, { paidPrice: p.price }); })
  };
  // البايعين اللي في العرض أمثلة، فطلباتهم بتتأكد بعد دقيقة وتطلع في الطريق بعد 3 دقايق
  const move = () => {
    const due = raw.orders.map(o => [o, Date.now() - (o.since || o.at)]).filter(([o, age]) => o.seller === 'shop' && ((o.status === 'placed' && age > 6e4) || (o.status === 'confirmed' && age > 18e4)));
    if (due.length) change(() => due.forEach(([o, age]) => { o.status = age > 18e4 ? 'shipped' : 'confirmed'; })).catch(() => { });
  };
  setTimeout(move); setInterval(move, 1e4);
  return api;
}

/* ---------- النسخة الحقيقية ---------- */
async function liveBackend(onChange, cfg) {
  const sb = supabase.createClient(cfg.url, cfg.key), ok = async q => { const { data, error } = await q; if (error) throw Object.assign(new Error(error.message), { code: error.message }); return data; };
  const ts = s => s ? Date.parse(s) : 0;
  let me = null, data = blank(), channel = null, timer;
  const listing = r => ({ id: r.id, sellerId: r.seller_id, seller: r.profiles?.name || '', name: r.name, cat: r.cat, price: r.price, old: r.old, cond: r.cond, stock: r.stock, city: r.city, desc: r.descr, img: r.img, photo: r.photo, paused: r.paused, blocked: r.blocked, paidPrice: r.paid_price, at: ts(r.created_at) });
  async function load() {
    const id = me?.id, none = Promise.resolve([]);
    const [ls, st, orders, convs, msgs, pays, reports, stats] = await Promise.all([
      ok(sb.from('listings').select('*, profiles(name)').order('created_at', { ascending: false }).limit(1000)), ok(sb.from('settings').select('*').single()),
      id ? ok(sb.from('orders').select('*, order_items(*), buyer:profiles!orders_buyer_id_fkey(name), seller:profiles!orders_seller_id_fkey(name)').order('created_at', { ascending: false }).limit(200)) : none,
      id ? ok(sb.from('conversations').select('*, buyer:profiles!conversations_buyer_id_fkey(name), seller:profiles!conversations_seller_id_fkey(name)').order('created_at', { ascending: false }).limit(200)) : none,
      id ? ok(sb.from('messages').select('*').order('created_at', { ascending: false }).limit(1000)) : none,
      id ? ok(sb.from('payments').select('*, profiles(name)').order('created_at', { ascending: false }).limit(200)) : none,
      me?.admin ? ok(sb.from('reports').select('*, listings(name)').eq('open', true).limit(200)) : none, me?.admin ? ok(sb.rpc('admin_stats')) : null]);
    if (id !== me?.id) return;
    data = {
      listings: ls.map(listing), settings: { payTo: st.pay_to, rate: Number(st.fee_rate), rates: st.fee_rates, shipNear: st.ship_near, shipFar: st.ship_far }, stats,
      orders: orders.map(o => ({ id: o.id, at: ts(o.created_at), status: o.status, buyer: o.buyer_id, seller: o.seller_id, sellerName: o.seller?.name, name: o.name, phone: o.phone, gov: o.gov, address: o.address, note: o.note, ship: o.ship, total: o.total, items: o.order_items.map(i => ({ id: i.listing_id, name: i.name, price: i.price, qty: i.qty, img: i.img, photo: i.photo, cat: i.cat })) })),
      convs: convs.map(c => ({ id: c.id, listing: c.listing_id, listingName: c.listing_name, buyer: c.buyer_id, seller: c.seller_id, buyerName: c.buyer?.name, sellerName: c.seller?.name, at: ts(c.created_at) })),
      msgs: msgs.reverse().map(m => ({ id: m.id, conv: m.conv_id, from: m.sender_id, text: m.body, at: ts(m.created_at), read: !!m.read_at })),
      pays: pays.map(p => ({ id: p.id, seller: p.seller_id, sellerName: p.profiles?.name, listing: p.listing_id, listingName: p.listing_name, price: p.price, amount: p.amount, ref: p.ref, status: p.status, at: ts(p.created_at) })),
      reports: reports.map(r => ({ id: r.id, listing: r.listing_id, listingName: r.listings?.name, reason: r.reason, open: r.open, at: ts(r.created_at) }))
    };
    onChange();
  }
  async function session(s) {
    if (channel) { sb.removeChannel(channel); channel = null; }
    if (!s?.user) me = null;
    else {
      const [name, admin] = await Promise.all([ok(sb.rpc('ensure_profile')), ok(sb.rpc('is_admin'))]);
      me = { id: s.user.id, name, admin };
      const soon = () => { clearTimeout(timer); timer = setTimeout(() => load().catch(() => { }), 250); };
      channel = sb.channel('me'); for (const table of ['messages', 'orders', 'conversations']) channel.on('postgres_changes', { event: '*', schema: 'public', table }, soon); channel.subscribe();
    }
    await load();
  }
  const after = async q => { const r = await ok(q); await load(); return r; };
  const row = p => ({ name: p.name, cat: p.cat, price: p.price, old: p.old, cond: p.cond, stock: p.stock, city: p.city, descr: p.desc, img: p.img, photo: p.photo || '', paused: !!p.paused });
  await session((await sb.auth.getSession()).data.session);
  addEventListener('visibilitychange', () => { if (!document.hidden) load().catch(() => { }); });
  return {
    kind: 'live', canUpload: true, maxPhotos: 1, get me() { return me; }, get data() { return data; },
    signUp: async (name, email, password) => { const { data: d, error } = await sb.auth.signUp({ email, password, options: { data: { name } } }); if (error) throw error; if (!d.session) return 'confirm'; await session(d.session); },
    signIn: async (email, password) => { const { data: d, error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error; await session(d.session); },
    signOut: async () => { await sb.auth.signOut(); await session(null); },
    photoUrl: p => sb.storage.from('photos').getPublicUrl(p).data.publicUrl,
    upload: async blob => { const path = me.id + '/' + crypto.randomUUID() + '.jpg'; await ok(sb.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' })); return path; },
    saveListing: async p => (await after(p.id ? sb.from('listings').update(row(p)).eq('id', p.id).select('id').single() : sb.from('listings').insert(row(p)).select('id').single())).id,
    removeListing: id => after(sb.from('listings').delete().eq('id', id)),
    placeOrder: (f, lines) => after(sb.rpc('place_order', { items: lines.map(l => ({ id: l.p.id, qty: l.qty })), name: f.name, phone: f.phone, gov: f.gov, address: f.address, note: f.note })),
    setStatus: (id, s) => after(sb.rpc('set_order_status', { order_id: id, new_status: s })),
    openConv: p => after(sb.rpc('open_conversation', { listing: p.id })),
    send: (conv, text) => after(sb.from('messages').insert({ conv_id: conv, body: text })),
    markRead: conv => after(sb.rpc('mark_read', { conv })),
    submitFee: (id, ref) => after(sb.rpc('submit_fee', { listing: id, ref })),
    decidePay: (id, yes) => after(sb.rpc('decide_payment', { payment: id, approve: yes })),
    report: (p, reason) => after(sb.from('reports').insert({ listing_id: p.id, reason })),
    block: (id, on) => after(sb.rpc('block_listing', { listing: id, block: on })),
    saveSettings: s => after(sb.from('settings').update({ pay_to: s.payTo, fee_rate: s.rate, fee_rates: s.rates, ship_near: s.shipNear, ship_far: s.shipFar }).eq('id', 1))
  };
}
