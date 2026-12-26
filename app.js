{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/* ---------- اللغة والخلفية ---------- */
let lang = document.documentElement.lang === 'en' ? 'en' : 'ar';
const t = (s, ...a) => (lang === 'en' && Object.hasOwn(EN, s) ? EN[s] : s ?? '').replace(/\{(\d)\}/g, (_, i) => a[i]);
const demoText = (p, i) => lang === 'en' && EN_PRODUCTS[p.id]?.[i];
const nm = p => demoText(p, 0) || p.name, ds = p => demoText(p, 1) || p.desc;
const fixed = [];                           // النصوص الثابتة في index.html بأصلها العربي
{
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) { const n = w.currentNode, s = n.data.trim(); if (/[\u0621-\u064A]/.test(s) && !n.parentElement.closest('script')) fixed.push([x => { n.data = n.data.replace(n.data.trim(), () => x); }, s]); }
  for (const a of ['placeholder', 'aria-label']) document.querySelectorAll(`[${a}]`).forEach(e => fixed.push([x => e.setAttribute(a, x), e.getAttribute(a)]));
}
const isDark = () => { const d = document.documentElement.dataset.theme; return d ? d === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
function themeLabel() { $('themeBtn').setAttribute('aria-label', t(isDark() ? 'خلفية فاتحة' : 'خلفية غامقة')); $('themeBtn').title = $('themeBtn').getAttribute('aria-label'); $('themeBtn').dataset.dark = isDark(); document.querySelector('meta[name=theme-color]')?.setAttribute('content', isDark() ? '#4b1f73' : '#ffcb1f'); }
function fillSelects() {
  for (const [id, html] of [['oGov', govOpts()], ['sCity', govOpts()], ['sCat', CATS.map(c => `<option value="${c.id}">${t(c.name)}</option>`).join('')]]) { const v = $(id).value; $(id).innerHTML = html; if (v) $(id).value = v; }
}
const govOpts = () => GOVS.map(g => `<option value="${g}">${t(g)}</option>`).join('');
function applyLang() {
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
  fixed.forEach(([set, s]) => set(t(s)));
  $('langBtn').textContent = lang === 'en' ? 'ع' : 'EN'; $('langBtn').lang = lang === 'en' ? 'ar' : 'en';
  $('langBtn').setAttribute('aria-label', lang === 'en' ? 'التبديل للعربية' : 'Switch to English');
  fillSelects(); themeLabel(); sellLabels(); loginLabels();
}
const money = n => Number(n || 0).toLocaleString('en-US') + ' ' + t('جنيه');
const digits = s => String(s).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const num = s => Math.floor(Number(digits(s).replace(/[,،\s]/g, ''))) || 0;
const catOf = id => CATS.find(c => c.id === id) || CATS[0];
const local = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('aio.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('aio.' + k, JSON.stringify(v)); } catch { } }
};

/* ---------- البيانات ---------- */
let cart = local.get('cart', {});           // { id: qty }
let favs = local.get('favs', []);
let api = null, D = blank(), ME = null, state = 'loading';
D.listings = CONFIG.url ? [] : PRODUCTS.map(p => ({ ...p, sellerId: 'shop', at: 0 }));

const ready = (async () => {
  await null; // نستنى باقي الملف يتعرّف الأول
  try {
    if (CONFIG.url) {
      if (!window.supabase) await new Promise((ok, no) => { const e = document.createElement('script'); e.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/dist/umd/supabase.js'; e.onload = ok; e.onerror = no; document.head.append(e); });
      api = await liveBackend(sync, CONFIG);
    } else api = await demoBackend(sync);
    state = 'ready';
  } catch (e) { console.error(e); state = 'error'; }
  sync();
})();
function sync() {
  if (api) { D = api.data; ME = api.me; $('photoBox').hidden = !api.canUpload; sellLabels(); if (editing !== null && $('pics').innerHTML) renderPics(); }
  refresh();
}

const payOf = id => D.pays.find(r => r.listing === id);   // آخر تحويل للمنتج
const all = () => D.listings.filter(p => !p.paused && !p.blocked && isPaid(p));
const find = id => D.listings.find(p => p.id === id);
const isMine = p => !!ME && p.sellerId === ME.id;
const mine = () => D.listings.filter(isMine);
const off = p => p.old > p.price ? Math.round((1 - p.price / p.old) * 100) : 0;
const lines = () => Object.entries(cart).map(([id, qty]) => ({ p: find(id), qty })).filter(l => l.p && !l.p.paused && !l.p.blocked && isPaid(l.p) && !isMine(l.p) && l.p.stock > 0).map(l => ({ p: l.p, qty: Math.min(l.qty, l.p.stock) }));
const subtotal = () => lines().reduce((s, l) => s + l.p.price * l.qty, 0);
const parcels = () => new Set(lines().map(l => l.p.sellerId + '|' + (l.p.demo ? l.p.seller : ''))).size;
const shipping = gov => (NEAR.includes(gov) ? D.settings.shipNear : D.settings.shipFar) * parcels();
const unread = conv => D.msgs.filter(m => !m.read && m.from !== ME?.id && (!conv || m.conv === conv)).length;
const newSales = () => D.orders.filter(o => o.seller === ME?.id && o.status === 'placed').length;

/* ---------- قطع الواجهة ---------- */
const src = p => p.photo && api ? esc(api.photoUrl(p.photo)) : 'img/' + (PRODUCTS.some(x => x.img === p.img) ? p.img : 'package') + '.webp';
const pic = (p, url = src(p)) => `<div class="pic"><img src="${url}" alt="" loading="lazy"></div>`;
const heart = '<svg viewBox="0 0 24 24"><path d="M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7.3 4.2 4.2 0 0 1 20 9.2C20 15 12 20 12 20z"/></svg>';
const starsHtml = n => `<span class="rated" role="img" aria-label="${t('{0} من 5 نجوم', n)}"><span aria-hidden="true">${'★'.repeat(Math.round(n))}<i>${'★'.repeat(5 - Math.round(n))}</i></span></span>`;
const about = f => { const rs = (D.reviews || []).filter(f); return { rs, n: rs.length, avg: Math.round(rs.reduce((s, r) => s + r.stars, 0) / rs.length * 10) / 10 }; };
const ofItem = p => about(r => r.listing === p.id), ofSeller = p => about(r => !r.listing && r.seller === sellerKey(p.sellerId, p.seller));
const avgHtml = a => a.n ? `<span class="avg">${starsHtml(a.avg)} ${a.avg} (${a.n})</span>` : '';
const reviewList = a => a.rs.map(r => `<li><p>${starsHtml(r.stars)} <b>${esc(r.name)}</b> <span class="meta">${day(r.at)}</span></p>${r.text ? `<p>${esc(r.text)}</p>` : ''}${ME?.admin ? `<button class="link danger" data-unrate="${esc(r.id)}">${t('احذف التقييم')}</button>` : ''}</li>`).join('');
const priceHtml = p => `<div class="price"><span>${money(p.price)}</span>${off(p) ? `<s>${Number(p.old).toLocaleString('en-US')}</s>` : ''}</div>`;
const favBtn = p => `<button class="fav" data-fav="${p.id}" aria-pressed="${favs.includes(p.id)}" aria-label="${t('المفضلة')}: ${esc(nm(p))}">${heart}</button>`;
const card = p => `<article class="card"><a href="#p-${p.id}">${pic(p)}<h3>${esc(nm(p))}</h3>${priceHtml(p)}<div class="meta">${p.cond === 'used' ? t('مستعمل') + t('، ') : ''}${esc(t(p.city))}</div>${avgHtml(ofItem(p))}</a>${off(p) ? `<span class="off">${t('خصم {0}%', off(p))}</span>` : ''}${favBtn(p)}<button class="add" data-add="${p.id}" aria-label="${t('أضف للسلة')}: ${esc(nm(p))}" ${p.stock > 0 && !isMine(p) ? '' : 'disabled'}>${isMine(p) ? t('منتجك') : p.stock > 0 ? t('أضف للسلة') : t('خلصت الكمية')}</button></article>`;
const ICONS = {
  box: '<path d="M12 3 3.5 7.3v9.4L12 21l8.5-4.3V7.3zM3.5 7.3 12 11.6l8.5-4.3M12 11.6V21"/>',
  cart: '<path d="M3 4h2.5l2.2 11h10l2-7.5H6.4"/><circle cx="9" cy="19" r="1.3"/><circle cx="16.5" cy="19" r="1.3"/>',
  chat: '<path d="M4 5h16v11H11l-4.5 4v-4H4z"/>',
  truck: '<path d="M2.5 6h11v10h-11zM13.5 9.5h4l3.5 3.5v3h-7.5"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  cash: '<path d="M3 7h18v10H3z"/><circle cx="12" cy="12" r="2.3"/><path d="M6.5 12h.01M17.5 12h.01"/>'
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
const empty = (img, text, href, label) => `<div class="empty">${icon(img)}<p>${text}</p>${href ? `<a class="cta" href="${href}">${label}</a>` : ''}</div>`;
const qtyHtml = (id, q, max) => `<span class="qty"><button data-q="${id}" data-d="1" aria-label="${t('زوّد')}" ${q >= max ? 'disabled' : ''}>+</button><b>${q}</b><button data-q="${id}" data-d="-1" aria-label="${t('قلّل')}" ${q <= 1 ? 'disabled' : ''}>−</button></span>`;
const totals = gov => { const s = subtotal(); return `<div><span>${t('المنتجات')}</span><b>${money(s)}</b></div>` + (gov ? `<div><span>${t('الشحن إلى {0}', esc(t(gov)))}${parcels() > 1 ? ` (${t('{0} بايعين', parcels())})` : ''}</span><b>${money(shipping(gov))}</b></div><div class="tot"><span>${t('الإجمالي')}</span><span>${money(s + shipping(gov))}</span></div>` : `<div class="soft"><span>${t('الشحن بيتحسب حسب المحافظة')}</span></div>`); };

let toastTimer;
function toast(text, label, fn, ms = 5000) {
  const t = $('toast'); t.textContent = text;
  if (label) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { t.classList.remove('on'); fn(); }; t.append(b); }
  t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

/* ---------- الصفحات ---------- */
const SCENES = [['sofa', 1], ['luggage', 1], ['cooking', 1], ['teddy_bear', 1], ['headphone', 2]];   // صور واجهة الصفحة الرئيسية من shots/
const views = {
  home() {
    const deals = all().filter(off).sort((a, b) => off(b) - off(a)).slice(0, 5), used = all().filter(p => p.cond === 'used').slice(0, 5);
    const fresh = all().filter(p => !p.demo).slice(0, 5);
    const row = (title, h, items) => items.length ? `<section class="wrap"><div class="head"><h2>${title}</h2><a href="${h}">${t('شوف الكل')}</a></div><div class="grid">${items.map(card).join('')}</div></section>` : '';
    const inCat = id => row(t(catOf(id).name), '#cat-' + id, all().filter(p => p.cat === id).slice(0, 5));
    return `<section class="hero"><div class="in"><div class="say"><h1>${t('كل اللي محتاجه في مكان واحد')}</h1><p>${t('{0} قسم من الموبايلات للأثاث للسوبر ماركت، اشتري منهم أو اعرض منتجك.', CATS.length)}</p>
      <div class="acts"><a class="cta" href="#all">${t('ابدأ التسوق')}</a><a class="ghost" href="#sell">${t('بيع منتجك')}</a></div></div>
      <div class="scenes">${SCENES.map(([img, n]) => { const c = catOf(PRODUCTS.find(p => p.img === img).cat); return `<a href="#cat-${c.id}"><img src="shots/${img}_${n}.webp" alt=""><span>${t(c.name)}</span></a>`; }).join('')}</div></div></section>
      <ul class="perks wrap"><li>${icon('cash')}${t('الدفع كاش عند الاستلام')}</li><li>${icon('truck')}${t('توصيل لكل المحافظات')}</li><li>${icon('chat')}${t('كلّم البايع قبل ما تشتري')}</li></ul>
      <section class="wrap"><h2>${t('الأقسام')}</h2><div class="cats">${CATS.map(c => `<a href="#cat-${c.id}"><img src="img/${c.img}.webp" alt="">${t(c.name)}</a>`).join('')}</div></section>
      ${row(t('وصل جديد'), '#all', fresh)}${row(t('أكبر الخصومات'), '#deals', deals)}
      ${inCat('furniture')}
      <section class="sellband"><div class="wrap"><img src="img/bicycle.webp" alt="" loading="lazy"><div><h2>${t('عندك حاجة مش محتاجها؟')}</h2><p>${t('صوّرها، حدد سعرها، وانشرها في القسم المناسب.')}</p><a class="cta" href="#sell">${t('اعرض منتجك')}</a></div></div></section>
      ${row(t('مستعمل بحالة كويسة'), '#used', used)}${inCat('shoes')}`;
  },
  product(id) {
    const p = find(id);
    if (!p) return `<section class="wrap">${state === 'loading' ? `<p role="status">${t('بنحمّل المنتج…')}</p>` : empty('box', t('المنتج ده مش موجود أو اتشال.'), '#all', t('كل المنتجات'))}</section>`;
    const c = catOf(p.cat), rel = all().filter(x => x.cat === p.cat && x.id !== p.id).slice(0, 5), own = isMine(p), rItem = ofItem(p), rSeller = ofSeller(p);
    return `<section class="wrap"><div class="product">${gallery(p)}<div class="info"><a href="#cat-${c.id}">${t(c.name)}</a><h1>${esc(nm(p))}</h1>${avgHtml(rItem)}${priceHtml(p)}<p>${esc(ds(p))}</p>
      <dl class="facts"><dt>${t('الحالة')}</dt><dd>${p.cond === 'used' ? t('مستعمل') : t('جديد')}</dd><dt>${t('المتاح')}</dt><dd>${p.stock > 0 ? p.stock : t('خلصت الكمية')}</dd><dt>${t('المكان')}</dt><dd>${esc(t(p.city))}</dd><dt>${t('البايع')}</dt><dd>${esc(t(p.seller))} ${avgHtml(rSeller)}</dd></dl>
      ${own && !isPaid(p) ? `<p class="note">${t('المنتج مش ظاهر للناس لسه.')} ${feeState(p)}${t('.')}</p>${needsFee(p) ? `<a class="cta" href="#pay-${p.id}">${t('ادفع الرسوم')}</a>` : ''}` : ''}${p.blocked ? `<p class="note">${t('المنتج ده موقوف من إدارة التطبيق.')}</p>` : ''}<div class="acts">${own ? `<a class="cta" href="#edit-${p.id}">${t('عدّل المنتج')}</a>` : `<button class="cta" data-add="${p.id}" ${p.stock > 0 ? '' : 'disabled'}>${t('أضف للسلة')}</button><button class="ghost" data-chat="${p.id}">${t('كلّم البايع')}</button>`}<button class="ghost" data-fav="${p.id}" data-text aria-pressed="${favs.includes(p.id)}">${favs.includes(p.id) ? t('شيل من المفضلة') : t('ضيف للمفضلة')}</button></div>${own ? '' : `<form class="report" data-report="${p.id}"><details><summary>${t('بلّغ عن المنتج')}</summary><label>${t('إيه المشكلة؟')}<input name="reason" maxlength="300"></label><button class="ghost">${t('ابعت البلاغ')}</button></details></form>`}${ME?.admin ? `<button class="link danger" data-block="${p.id}" data-on="${p.blocked ? '' : 1}">${p.blocked ? t('رجّع المنتج') : t('احظر المنتج')}</button>` : ''}</div></div>
      ${rItem.n ? `<div class="block"><h2>${t('تقييمات المنتج')}</h2><ul class="reviews">${reviewList(rItem)}</ul></div>` : ''}${rSeller.n ? `<div class="block"><h2>${t('تقييمات البايع')}</h2><ul class="reviews">${reviewList(rSeller)}</ul></div>` : ''}
      ${rel.length ? `<div class="block"><h2>${t('من نفس القسم')}</h2><div class="grid">${rel.map(card).join('')}</div></div>` : ''}</section>`;
  },
  rate(id) {
    const o = D.orders.find(o => o.id === id), old = l => (D.reviews || []).find(r => r.order === id && (r.listing || '') === l);
    const part = (key, title, img, was) => `<fieldset class="rate-part" data-key="${esc(key)}"><legend>${title}</legend>${img}<div class="stars">${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="s-${esc(key)}" value="${n}" ${was?.stars === n ? 'checked' : ''}><span aria-hidden="true">★</span><span class="vh">${t('{0} من 5 نجوم', n)}</span></label>`).join('')}</div><label>${t('تعليقك (اختياري)')}<textarea rows="2" maxlength="400">${esc(was?.text || '')}</textarea></label></fieldset>`;
    return `<section class="wrap"><h1>${t('قيّم طلبك')}</h1><form id="rateForm" class="form narrow" data-order="${esc(id)}" novalidate>
      ${o.items.map(i => part(i.id, esc(nm(i)), pic(i), old(i.id))).join('')}${part('', `${t('البايع')}: ${esc(t(o.sellerName))}`, '', old(''))}
      <p class="err" id="rErr" role="alert"></p><button class="cta" id="rBtn">${t('ابعت التقييم')}</button></form></section>`;
  },
  credits() {
    const cc = (v, text) => `<a href="https://creativecommons.org/licenses/by/${v}/">${text}</a>`;
    return `<section class="wrap credits"><h1>${t('مصادر الصور')}</h1><p>${t('صور منتجات العرض صور حقيقية متاحة برخص مفتوحة، واتقصّت واتصغّرت عشان تناسب الموقع. أصحابها ملهمش علاقة بالتطبيق.')}</p>
      <h2>Amazon Berkeley Objects</h2><p>${t('كل الصور ما عدا اللي في القايمة تحت.')}</p><p dir="ltr"><a href="https://amazon-berkeley-objects.s3.amazonaws.com/index.html">Amazon Berkeley Objects</a>, © Amazon.com, ${cc('4.0', 'CC BY 4.0')}. Dataset: Matthieu Guillaumin, Thomas Dideriksen, Kenan Deng, Himanshu Arora (Amazon.com), Jasmine Collins, Jitendra Malik (UC Berkeley).</p>
      <h2>Flickr</h2><p>${t('الصور دي برخصة')} ${cc('2.0', 'CC BY 2.0')}</p>
      <ul>${CREDITS.map(([img, title, by, url]) => `<li><img src="img/${img}.webp" alt="" loading="lazy"><span>${esc(nm(PRODUCTS.find(p => p.img === img)))}<br><bdi dir="ltr"><a href="${esc(url)}">${esc(title)}</a>, © ${esc(by)}</bdi></span></li>`).join('')}</ul></section>`;
  },
  cart() {
    const ls = lines();
    if (!ls.length) return `<section class="wrap"><h1>${t('السلة')}</h1>${empty('cart', t('السلة فاضية.'), '#all', t('ابدأ التسوق'))}</section>`;
    return `<section class="wrap"><h1>${t('السلة')}</h1><div class="two"><div>${ls.map(({ p, qty }) => `<div class="line"><a href="#p-${p.id}" aria-hidden="true" tabindex="-1">${pic(p)}</a><div><h3><a href="#p-${p.id}">${esc(nm(p))}</a></h3><div class="meta">${t('البايع')}: ${esc(t(p.seller))}</div>${qtyHtml(p.id, qty, p.stock)}</div><div class="end"><b>${money(p.price * qty)}</b><button class="link" data-del="${p.id}">${t('شيل من السلة')}</button></div></div>`).join('')}</div>
      <aside class="sum">${totals()}<a class="cta" href="#checkout">${t('إتمام الطلب')}</a></aside></div></section>`;
  },
  account() {
    const fv = favs.map(find).filter(p => p && !p.paused && !p.blocked && isPaid(p)), bought = D.orders.filter(o => o.buyer === ME.id), sold = D.orders.filter(o => o.seller === ME.id), my = mine();
    const block = (title, body) => `<div class="block"><h2>${title}</h2>${body}</div>`, none = s => `<p class="soft">${s}</p>`;
    return `<section class="wrap"><div class="head"><h1>${api.kind === 'live' ? esc(ME.name) : t('حسابي')}</h1><div class="acts">${ME.admin ? `<a class="cta" href="#admin">${t('لوحة التحكم')}</a>` : ''}<a class="ghost" href="#messages">${t('الرسائل')}${unread() ? ` (${unread()})` : ''}</a>${canInstall() ? `<button class="ghost" data-install>${t('ثبّت التطبيق')}</button>` : ''}${api.kind === 'live' ? `<button class="ghost" data-out>${t('خروج')}</button>` : ''}</div></div>
      ${api.saved === 'browser' ? `<p class="note" style="margin-top:14px">${t('بياناتك محفوظة على المتصفح ده بس، ومش هتظهر على جهاز تاني.')}</p>` : ''}
      ${sold.length ? block(t('طلبات جاية لك'), sold.map(o => orderCard(o, true)).join('')) : ''}
      ${block(t('منتجاتي المعروضة'), (my.length ? my.map(p => `<div class="line"><a href="#p-${p.id}" aria-hidden="true" tabindex="-1">${pic(p)}</a><div><h3><a href="#p-${p.id}">${esc(nm(p))}</a></h3><div class="meta">${money(p.price)}${t('، ')}${p.blocked ? t('محظور') : p.paused ? t('موقوف') : !isPaid(p) ? feeState(p) : t('معروض للبيع')}</div></div><div class="end">${needsFee(p) ? `<a class="link" href="#pay-${p.id}"><b>${t('ادفع الرسوم')}</b></a>` : ''}<a class="link" href="#edit-${p.id}">${t('تعديل')}</a><button class="link" data-pause="${p.id}">${p.paused ? t('رجّعه للعرض') : t('وقّف العرض')}</button><button class="link danger" data-rm="${p.id}">${t('حذف')}</button></div></div>`).join('') : none(t('لسه ما عرضتش منتجات.'))) + `<p style="margin-top:16px"><a class="cta" href="#sell">${t('اعرض منتج جديد')}</a></p>`)}
      ${block(t('طلباتي'), bought.length ? bought.map(o => orderCard(o, false)).join('') : none(t('لسه ما عملتش طلبات.')))}
      ${block(t('المفضلة'), fv.length ? `<div class="grid">${fv.map(card).join('')}</div>` : none(t('دوس على القلب في أي منتج عشان تلاقيه هنا.')))}</section>`;
  },
  messages() {
    const cs = D.convs.map(c => ({ c, last: D.msgs.filter(m => m.conv === c.id).at(-1) })).filter(x => x.last).sort((a, b) => b.last.at - a.last.at);
    return `<section class="wrap"><h1>${t('الرسائل')}</h1>${cs.length ? cs.map(({ c, last }) => `<a class="conv" href="#chat-${c.id}">${pic(find(c.listing) || { img: 'package', cat: '' })}<span><b>${esc(t(other(c)))}</b><span class="meta">${esc(convName(c))}</span><span class="last">${last.from === ME.id ? t('إنت: ') : ''}${esc(last.text)}</span></span>${unread(c.id) ? `<i class="dot">${unread(c.id)}</i>` : ''}</a>`).join('') : empty('chat', t('مفيش رسائل لسه. افتح أي منتج ودوس "كلّم البايع".'), '#all', t('كل المنتجات'))}</section>`;
  },
  done() {
    return `<section class="wrap">${empty('truck', `<strong>${t('طلبك اتسجل')}</strong><br>${t('البايع هيشوف طلبك ويأكده، والدفع كاش عند الاستلام.')}${api?.kind === 'demo' ? `<br><span class="soft">${t('دي نسخة تجريبية، فمفيش شحنة حقيقية هتوصل.')}</span>` : ''}`, '#account', t('شوف طلباتي'))}</section>`;
  }
};
const needsFee = p => !isPaid(p) && !p.blocked && payOf(p.id)?.status !== 'pending';
const feeState = p => ({ pending: t('التحويل بيتراجع'), rejected: t('التحويل اترفض، راجع رقم العملية') })[payOf(p.id)?.status] || (p.paidPrice ? t('مستني فرق الرسوم') : t('مستني دفع الرسوم'));
const isRated = o => (D.reviews || []).some(r => r.order === o.id);
const STATUS = { placed: 'مستني تأكيد البايع', confirmed: 'البايع أكّد الطلب', shipped: 'في الطريق', delivered: 'اتسلّم', cancelled: 'ملغي' };
const STEP = { placed: 'أكّد الطلب', confirmed: 'اتشحن', shipped: 'اتسلّم' };
const day = at => new Date(Number(at)).toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
const other = c => c.buyer === ME.id ? c.sellerName : c.buyerName;
const convName = c => { const p = find(c.listing); return p ? nm(p) : c.listingName; };
const orderCard = (o, asSeller) => `<article class="order"><header><span>${t('طلب {0}', esc(String(o.id).slice(-6).toUpperCase()))}</span><span class="${o.status === 'cancelled' ? 'danger' : ''}">${t(STATUS[o.status] || STATUS.placed)}</span></header><div class="mini">${o.items.map(i => `<img src="${src(i)}" alt="">`).join('')}</div><p>${o.items.map(i => `${esc(nm(i))} × ${Number(i.qty) || 1}`).join(t('، '))}</p><p class="soft">${day(o.at)}${t('، ')}${asSeller ? '' : `${t('البايع')}: ${esc(t(o.sellerName))}${t('، ')}`}${esc(t(o.gov))}</p>${asSeller ? `<p>${esc(o.name)}${t('، ')}<bdi dir="ltr">${esc(o.phone)}</bdi><br>${esc(o.address)}${o.note ? `<br>${esc(o.note)}` : ''}</p>` : ''}<div class="price">${money(o.total)}</div><div class="acts start">${asSeller && STEP[o.status] ? `<button class="cta" data-step="${esc(o.id)}">${t(STEP[o.status])}</button>` : ''}${!asSeller && o.status === 'shipped' ? `<button class="cta" data-got="${esc(o.id)}">${t('استلمت الطلب')}</button>` : ''}${!asSeller && o.status === 'delivered' && api.rate ? `<a class="${isRated(o) ? 'link' : 'cta'}" href="#rate-${esc(o.id)}">${t(isRated(o) ? 'عدّل تقييمك' : 'قيّم الطلب')}</a>` : ''}${o.status === 'placed' || (asSeller && o.status === 'confirmed') ? `<button class="link danger" data-cancel="${esc(o.id)}">${t('إلغاء الطلب')}</button>` : ''}</div></article>`;

/* ---------- المحادثة ---------- */
let chatId = '', shown = '';
function renderChat(id) {
  const c = D.convs.find(c => c.id === id); if (!c) return false;
  if (chatId !== id) { chatId = id; shown = ''; $('chatText').value = ''; $('chatErr').textContent = ''; }
  const p = find(c.listing), ms = D.msgs.filter(m => m.conv === id);
  $('chatHead').innerHTML = `<a class="link" href="#messages">${t('كل الرسائل')}</a><h1>${esc(t(other(c)))}</h1>${p ? `<a class="about" href="#p-${p.id}">${pic(p)}<span>${esc(nm(p))}<br><b>${money(p.price)}</b></span></a>` : `<p class="soft">${esc(c.listingName)}</p>`}`;
  const html = ms.map(m => `<li class="${m.from === ME.id ? 'me' : ''}"><p>${esc(m.text)}</p><time>${new Date(m.at).toLocaleString(lang === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time></li>`).join('') || `<li class="soft">${t('ابدأ الكلام واسأل عن المنتج أو التوصيل.')}</li>`;
  if (html !== shown) { $('chatLog').innerHTML = shown = html; $('chatLog').scrollTop = 1e9; }
  if (unread(id) && !document.hidden) api.markRead(id).catch(() => { });
  return true;
}

/* ---------- رسوم النشر ---------- */
let payFor = '';
function renderPay(id) {
  const p = find(id); if (!p || !isMine(p) || !needsFee(p) || !feeDue(D.settings, p)) return false;
  if (payFor !== id) { payFor = id; $('pRef').value = ''; $('pErr').textContent = ''; }
  $('pItem').innerHTML = `<a class="about" href="#p-${p.id}">${pic(p)}<span>${esc(nm(p))}<br><b>${money(p.price)}</b></span></a>`;
  $('pOwed').textContent = money(feeDue(D.settings, p));
  $('pHow').textContent = p.paidPrice ? t('{0}% من الزيادة في السعر، من {1} لـ {2}.', rateOf(D.settings, p.cat), money(p.paidPrice), money(p.price)) : t('{0}% من سعر المنتج.', rateOf(D.settings, p.cat));
  $('pPay').textContent = D.settings.payTo ? t('حوّل المبلغ على: {0}', t(D.settings.payTo)) : t('صاحب التطبيق لسه ما كتبش بيانات التحويل.');
  $('pBtn').disabled = !D.settings.payTo;
  return true;
}

/* ---------- لوحة صاحب التطبيق ---------- */
let filled = false;
function renderAdmin() {
  if (!ME?.admin || !D.stats) return false;
  const s = D.stats, wait = D.pays.filter(p => p.status === 'pending');
  $('aStats').innerHTML = [['رسوم وصلتك', money(s.collected)], ['رسوم مستنية تأكيدك', money(s.waiting)], ['مبيعات اتسلّمت', money(s.delivered)], ['طلبات', s.orders], ['منتجات معروضة', s.listings], ['حسابات', s.users]].map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${v}</dd></div>`).join('');
  $('aPays').innerHTML = wait.length ? wait.map(r => `<div class="order"><header><span>${esc(r.listingName)}</span><span>${money(r.amount)}</span></header><p>${esc(t(r.sellerName))}${t('، ')}${t('سعر المنتج {0}', money(r.price))}</p><p>${t('رقم العملية')}: <bdi>${esc(r.ref)}</bdi></p><div class="acts start"><button class="cta" data-pay="${esc(r.id)}" data-ok="1">${t('الفلوس وصلت')}</button><button class="link danger" data-pay="${esc(r.id)}">${t('ارفض')}</button></div></div>`).join('') : `<p class="soft">${t('مفيش تحويلات مستنية.')}</p>`;
  $('aReports').innerHTML = D.reports.length ? D.reports.map(r => `<div class="order"><header><a href="#p-${esc(r.listing)}">${esc(r.listingName)}</a><span>${day(r.at)}</span></header><p>${esc(r.reason)}</p><div class="acts start"><button class="cta" data-block="${esc(r.listing)}" data-on="1">${t('احظر المنتج')}</button><button class="link" data-block="${esc(r.listing)}" data-on="">${t('البلاغ مش صحيح')}</button></div></div>`).join('') : `<p class="soft">${t('مفيش بلاغات.')}</p>`;
  if (!$('aRates').innerHTML) $('aRates').innerHTML = CATS.map(c => `<label><span></span><input id="rate-${c.id}" inputmode="decimal"></label>`).join('');
  CATS.forEach(c => { const i = $('rate-' + c.id); i.previousElementSibling.textContent = t(c.name); i.placeholder = t('العامة'); });
  if (!filled) { filled = true; CATS.forEach(c => { $('rate-' + c.id).value = D.settings.rates[c.id] ?? ''; }); $('aPay').value = D.settings.payTo; $('aRate').value = D.settings.rate; $('aNear').value = D.settings.shipNear; $('aFar').value = D.settings.shipFar; }
  return true;
}

/* ---------- قائمة المنتجات والبحث ---------- */
const norm = s => digits(s).toLowerCase().replace(/[\u064B-\u0652]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
function renderList(route) {
  const q = norm($('q').value.trim()), cat = route.startsWith('cat-') ? route.slice(4) : '';
  let items = all();
  if (cat) items = items.filter(p => p.cat === cat);
  if (route === 'deals') items = items.filter(off);
  if (route === 'used') items = items.filter(p => p.cond === 'used');
  if (route === 'search' && q) items = items.filter(p => { const h = norm([p.name, p.desc, catOf(p.cat).name, p.seller, p.city, ...(EN_PRODUCTS[p.id] || []), ...[catOf(p.cat).name, p.seller, p.city].map(x => EN[x])].join(' ')); return q.split(/\s+/).every(w => h.includes(w) || (w.startsWith('ال') && w.length > 4 && h.includes(w.slice(2)))); });
  const lo = num($('fMin').value), hi = num($('fMax').value), cond = $('fCond').value, sort = $('fSort').value;
  items = items.filter(p => p.price >= lo && (!hi || p.price <= hi) && (!cond || p.cond === cond));
  if (sort) items = [...items].sort({ low: (a, b) => a.price - b.price, high: (a, b) => b.price - a.price, sale: (a, b) => off(b) - off(a) }[sort]);
  $('listTitle').textContent = cat ? t(catOf(cat).name) : { deals: t('العروض والخصومات'), used: t('منتجات مستعملة'), search: q ? t('نتايج البحث عن "{0}"', $('q').value.trim()) : t('كل المنتجات') }[route] || t('كل المنتجات');
  $('listCount').textContent = t('عدد المنتجات: {0}', items.length);
  const chip = (h, t) => `<a href="#${h}" ${h === route ? 'aria-current="page"' : ''}>${t}</a>`;
  const chips = chip('all', t('الكل')) + chip('deals', t('العروض')) + CATS.map(c => chip('cat-' + c.id, t(c.name))).join('');
  if ($('chips').dataset.r !== route) { $('chips').innerHTML = chips; $('chips').dataset.r = route; $('chips').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }
  $('listGrid').innerHTML = items.length ? items.map(card).join('') : empty('box', t('مفيش منتجات بالمواصفات دي. جرّب كلمة تانية أو امسح الفلاتر.'));
}

/* ---------- نموذج البيع ---------- */
let pick = 'package', photos = [], editing = '', photoBusy = false;
const draft = () => ({ name: $('sName').value.trim(), cat: $('sCat').value, price: num($('sPrice').value), old: num($('sOld').value), cond: $('sCond').value, stock: num($('sStock').value), city: $('sCity').value, seller: $('sSeller').value.trim(), desc: $('sDesc').value.trim(), img: pick, photos, photo: photos[0] || '' });
function preview() {
  const d = draft();
  $('sPrev').innerHTML = `<article class="card">${pic(d)}<h3>${esc(d.name || t('اسم المنتج'))}</h3>${priceHtml(d)}<div class="meta">${d.cond === 'used' ? t('مستعمل') + t('، ') : ''}${esc(t(d.city))}</div>${off(d) ? `<span class="off">${t('خصم {0}%', off(d))}</span>` : ''}</article>`;
  const old = editing && mine().find(p => p.id === editing), rate = rateOf(D.settings, d.cat), due = feeDue(D.settings, { ...d, paidPrice: old?.paidPrice || 0 });
  $('sNet').textContent = !rate ? t('النشر في القسم ده من غير رسوم.') : due ? (old?.paidPrice ? t('زوّدت السعر، ففيه فرق رسوم {0}. المنتج هيختفي لحد تأكيد الدفع.', money(due)) : t('رسوم النشر {0} ({1}% من السعر)، بتدفعها مرة واحدة قبل ما المنتج يظهر.', money(due), rate)) : old?.paidPrice ? t('الرسوم مدفوعة.') : t('رسوم النشر {0}% من السعر، بتدفعها مرة واحدة قبل ما المنتج يظهر.', rate);
  $('sName').readOnly = $('sCat').disabled = !!old?.paidPrice; $('sLock').hidden = !old?.paidPrice;
  $('sBtn').textContent = due ? t('احفظ وكمّل للدفع') : t(editing ? 'احفظ التعديل' : 'انشر المنتج');
}
function renderPics() {
  const max = api?.maxPhotos || 1;
  $('photoList').innerHTML = api ? photos.map((id, i) => `<span class="thumb"><button type="button" data-main="${i}" aria-pressed="${!i}" aria-label="${t('خلي الصورة {0} هي الأساسية', i + 1)}"><img src="${esc(api.photoUrl(id))}" alt=""></button>${i || max < 2 ? '' : `<b>${t('الأساسية')}</b>`}<button type="button" class="drop" data-drop="${i}" aria-label="${t('شيل الصورة {0}', i + 1)}">×</button></span>`).join('') : '';
  $('photoAdd').hidden = photos.length >= max;
  $('photoHint').textContent = max > 1 ? photos.length > 1 ? t('دوس على أي صورة عشان تبقى الأساسية.') : t('لحد {0} صور.', max) : '';
  $('photoNote').hidden = api?.saved !== 'browser';
  const imgs = ['package', ...PRODUCTS.filter(p => p.cat === $('sCat').value).map(p => p.img)];
  if (!imgs.includes(pick)) pick = imgs[1] || 'package';
  $('pics').innerHTML = imgs.map(i => `<button type="button" data-pick="${i}" aria-pressed="${i === pick && !photos.length}" aria-label="${i === 'package' ? t('من غير صورة') : esc(nm(PRODUCTS.find(p => p.img === i)))}"><img src="img/${i}.webp" alt=""></button>`).join('');
  preview();
}
function sellLabels() {
  $('sellTitle').textContent = t(editing ? 'تعديل المنتج' : 'اعرض منتجك للبيع');
  $('sBtn').textContent = t(editing ? 'احفظ التعديل' : 'انشر المنتج');
  $('picLegend').textContent = t(api?.canUpload ? 'أو اختار شكل جاهز' : 'اختار شكل المنتج');
}
function openSell(id) {
  if (id === editing) { if (!$('pics').innerHTML) renderPics(); return; }
  const p = id && mine().find(x => x.id === id);
  if (id && !p) return;
  editing = id;
  $('sellForm').reset(); pick = 'package'; photos = [];
  if (p) {
    for (const [f, k] of [['sName', 'name'], ['sCat', 'cat'], ['sPrice', 'price'], ['sCond', 'cond'], ['sStock', 'stock'], ['sCity', 'city'], ['sSeller', 'seller'], ['sDesc', 'desc']]) $(f).value = p[k];
    $('sOld').value = p.old || ''; pick = p.img; photos = photosOf(p);
  }
  $('sErr').textContent = '';
  sellLabels();
  renderPics();
}
function check(errId, rules) {
  rules.forEach(([id]) => $(id).removeAttribute('aria-invalid'));
  const bad = rules.find(([, ok]) => !ok);
  $(errId).textContent = bad ? bad[2] : '';
  if (bad) { $(bad[0]).setAttribute('aria-invalid', 'true'); $(bad[0]).focus(); }
  return !bad;
}
const ERR = { unavailable: 'فيه منتج في السلة خلص أو اتغيّر. راجع السلة وجرّب تاني.', 'Invalid login credentials': 'الإيميل أو كلمة السر غلط.', 'User already registered': 'الإيميل ده له حساب. سجّل دخول.', pending: 'فيه تحويل مستني المراجعة.', locked: 'الاسم والقسم بيتثبتوا بعد دفع الرسوم.' };
const errText = e => t(ERR[e?.code] || ERR[e?.message] || (/duplicate key/.test(e?.message) ? 'اتبعت قبل كده.' : 'الحفظ ما نجحش. اتأكد من الاتصال وجرّب تاني.'));
async function busy(btn, errId, fn) {
  btn.disabled = true;
  try { await ready; await fn(); }
  catch (e) { $(errId).textContent = errText(e); }
  finally { btn.disabled = false; }
}

/* ---------- التنقل ---------- */
const route = () => location.hash.slice(1) || 'home';
const isList = r => ['all', 'deals', 'used', 'search'].includes(r) || (r.startsWith('cat-') && CATS.some(c => c.id === r.slice(4)));
function render() {
  const r = route(), list = isList(r), gated = /^(sell|account|messages|checkout|admin|(edit|chat|done|pay|rate)-.+)$/.test(r) && !(r === 'checkout' && !lines().length);
  let show = 'view', html = '';
  if (list) { show = 'listView'; renderList(r); }
  else if (gated && !ME) { if (state === 'ready') show = 'loginView'; else html = `<section class="wrap"><p role="status">${state === 'loading' ? t('بنحمّل بياناتك…') : t('مش قادرين نوصل للبيانات. اتأكد من الاتصال وافتح الصفحة تاني.')}</p></section>`; }
  else if (r === 'sell' || (r.startsWith('edit-') && mine().some(p => p.id === r.slice(5)))) { show = 'sellView'; openSell(r.startsWith('edit-') ? r.slice(5) : ''); }
  else if (r === 'checkout' && lines().length) { show = 'checkoutView'; $('oSum').innerHTML = lines().map(l => `<div><span>${esc(nm(l.p))} × ${l.qty}</span><span>${money(l.p.price * l.qty)}</span></div>`).join('') + totals($('oGov').value); }
  else if (r.startsWith('chat-') && renderChat(r.slice(5))) show = 'chatView';
  else if (r.startsWith('pay-') && renderPay(r.slice(4))) show = 'payView';
  else if (r === 'admin' && renderAdmin()) show = 'adminView';
  else if (r.startsWith('rate-') && api.rate && D.orders.some(o => o.id === r.slice(5) && o.buyer === ME.id && o.status === 'delivered')) html = views.rate(r.slice(5));
  else html = r.startsWith('p-') ? views.product(r.slice(2)) : r.startsWith('done-') ? views.done() : r === 'cart' || r === 'checkout' ? views.cart() : /^(messages|chat-)/.test(r) ? views.messages() : /^(account|edit-|pay-|admin|rate-)/.test(r) ? views.account() : r === 'credits' ? views.credits() : views.home();
  for (const id of ['view', 'listView', 'loginView', 'sellView', 'checkoutView', 'chatView', 'payView', 'adminView']) $(id).hidden = id !== show;
  if (show === 'view') {
    // بلاغ بيتكتب دلوقتي: ما نمسحوش لو وصل تحديث
    const w = document.querySelector('.report input'), key = [r, ME?.id, lang].join('|');
    if (!((w && w === document.activeElement && w.value || document.querySelector('#rateForm[data-dirty]')) && $('view').dataset.r === key)) $('view').innerHTML = html;
    $('view').dataset.r = key;
  }
  if (show !== 'chatView') chatId = ''; if (show !== 'adminView') filled = false; if (show !== 'payView') payFor = '';
  const badge = (id, n) => { $(id).textContent = n; $(id).hidden = !n; };
  badge('count', lines().reduce((s, l) => s + l.qty, 0)); badge('msgCount', unread()); badge('accCount', ME ? newSales() : 0);
  const cur = list || r.startsWith('p-') ? 'all' : /^(sell|edit-)/.test(r) ? 'sell' : /^(cart|checkout)$/.test(r) ? 'cart' : /^(account|done-|pay-|admin|rate-)/.test(r) ? 'account' : /^(messages|chat-)/.test(r) ? 'messages' : 'home';
  document.querySelectorAll('#nav a, #msgLink').forEach(a => a.dataset.n === cur ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('backBar').hidden = r === 'home'; $('main').classList.toggle('sub', r !== 'home');
  $('installBox').hidden = !canInstall();
  $('persona').hidden = api?.kind !== 'demo';
  if (api?.kind === 'demo') $('persona').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.as === ME.id));
}
// إعادة رسم بعد تغيير البيانات من غير ما نضيّع مكان المؤشر
function refresh() {
  const a = document.activeElement, key = a && ['data-q', 'data-fav', 'data-add', 'data-pause', 'data-as', 'data-shot'].find(k => a.hasAttribute?.(k));
  const sel = key && `[${key}="${CSS.escape(a.getAttribute(key))}"]` + (a.dataset.d ? `[data-d="${a.dataset.d}"]` : '');
  render();
  if (sel && !a.isConnected) document.querySelector('main ' + sel)?.focus({ preventScroll: true });
}
const go = h => { if (route() === h) render(); else location.hash = h; };
// كل صفحة جوه التطبيق ليها رقم في سجل المتصفح، عشان زرار الرجوع ما يخرّجش من الموقع ويرجّع لنفس المكان في الصفحة
history.scrollRestoration = 'manual';
let step = history.state?.step ?? 0;
const scrolls = {}, mark = () => history.replaceState({ step }, '');
if (history.state?.step == null) mark();
addEventListener('hashchange', () => {
  scrolls[step] = scrollY;
  const known = history.state?.step; if (known == null) { step++; mark(); delete scrolls[step]; } else step = known;
  $('toast').classList.remove('on'); render(); scrollTo(0, known == null ? 0 : scrolls[step] || 0); $('main').focus({ preventScroll: true });
});
$('backBtn').addEventListener('click', () => { if (step > 0) history.back(); else go('home'); });

/* ---------- صور المنتج في صفحته ---------- */
let shot = {}, touchX = null;
function gallery(p) {
  const own = photosOf(p), ph = own.length ? (api ? own.map(api.photoUrl) : []) : [src(p), ...p.shots || []];
  if (ph.length < 2) return pic(p);
  const i = shot.id === p.id ? Math.min(shot.i, ph.length - 1) : 0;
  return `<div class="gallery" data-n="${ph.length}" data-i="${i}">${pic(p, esc(ph[i]))}<div class="scroll shots">${ph.map((url, j) => `<button data-shot="${j}" aria-pressed="${i === j}" aria-label="${t('الصورة {0} من {1}', j + 1, ph.length)}"><img src="${esc(url)}" alt=""></button>`).join('')}</div></div>`;
}
document.addEventListener('touchstart', e => { touchX = e.target.closest('.gallery .pic') && e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
document.addEventListener('touchend', e => {
  const g = e.target.closest?.('.gallery'); if (touchX === null || !g) return;
  const dx = e.changedTouches[0].clientX - touchX, next = Number(g.dataset.i) + (dx < 0 === (document.documentElement.dir === 'ltr') ? 1 : -1); touchX = null;
  if (Math.abs(dx) > 40 && next >= 0 && next < g.dataset.n) { shot = { id: route().slice(2), i: next }; refresh(); }
});

/* ---------- التثبيت على الجهاز (الموقع العام بس، النسخة اللي فيها manifest) ---------- */
let prompt = null;
function canInstall() { return !!document.querySelector('link[rel=manifest]') && !matchMedia('(display-mode: standalone)').matches && !navigator.standalone; }
async function install() {
  if (prompt) { const p = prompt; prompt = null; p.prompt(); await p.userChoice; return; }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  toast(t(ios ? 'دوس على زرار المشاركة في المتصفح، وبعدين "إضافة إلى الشاشة الرئيسية".' : 'افتح قائمة المتصفح (⋮) واختار "تثبيت التطبيق" أو "إضافة إلى الشاشة الرئيسية".'), t('تمام'), () => { }, 15000);
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); prompt = e; });
addEventListener('appinstalled', () => { prompt = null; render(); });
if (document.querySelector('link[rel=manifest]') && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });

/* ---------- الأحداث ---------- */
let after = '';                             // الصفحة اللي نرجع لها بعد تسجيل الدخول
const setCart = c => { cart = c; local.set('cart', c); refresh(); };
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.add) {
    const p = find(d.add); if (!p || isMine(p)) return; const had = cart[p.id] || 0;
    if (had >= p.stock) return toast(t('دي كل الكمية المتاحة.'));
    setCart({ ...cart, [p.id]: had + 1 }); toast(t('اتضاف للسلة'), t('افتح السلة'), () => go('cart'));
  } else if (d.q) {
    const l = lines().find(l => l.p.id === d.q); if (l) setCart({ ...cart, [d.q]: Math.max(1, Math.min(l.p.stock, l.qty + Number(d.d))) });
  } else if (d.del) {
    const before = cart, { [d.del]: _, ...rest } = cart; setCart(rest); toast(t('اتشال من السلة'), t('رجّعه'), () => setCart(before));
  } else if (d.fav) {
    favs = favs.includes(d.fav) ? favs.filter(x => x !== d.fav) : [d.fav, ...favs]; local.set('favs', favs); refresh();
  } else if (d.pick) { pick = d.pick; photos = []; renderPics(); }
  else if (d.main) { const i = Number(d.main); photos = [photos[i], ...photos.filter((_, j) => j !== i)]; renderPics(); document.querySelector('#photoList button')?.focus(); }
  else if (d.drop) { photos = photos.filter((_, j) => j !== Number(d.drop)); renderPics(); (document.querySelector('#photoList .drop') || $('sPhoto')).focus(); }
  else if (d.shot) { shot = { id: route().slice(2), i: Number(d.shot) }; refresh(); }
  else if ('install' in d) install();
  else if (d.as) { filled = false; editing = '?'; api.actAs(d.as); }
  else if ('out' in d) { await api.signOut(); go('home'); }
  else if (d.chat || d.pause || d.rm || d.cancel || d.step || d.got || d.pay || d.block || d.unrate) {
    b.disabled = true;
    try {
      await ready;
      if (d.chat) { if (!ME) { after = 'p-' + d.chat; go('account'); } else go('chat-' + await api.openConv(find(d.chat))); }
      if (d.pause) { const p = find(d.pause); await api.saveListing({ ...p, paused: !p.paused }); }
      if (d.rm) {
        if (api.restoreListing) { await api.removeListing(d.rm); toast(t('المنتج اتحذف'), t('رجّعه'), () => api.restoreListing(d.rm).catch(e => toast(errText(e)))); }
        else if (b.dataset.sure) { await api.removeListing(d.rm); toast(t('المنتج اتحذف')); }
        else { b.disabled = false; b.dataset.sure = 1; b.textContent = t('متأكد؟ احذف نهائي'); return; }
      }
      if (d.unrate) { await api.removeReview(d.unrate); toast(t('التقييم اتحذف')); }
      if (d.cancel) { await api.setStatus(d.cancel, 'cancelled'); toast(t('الطلب اتلغى')); }
      if (d.step) await api.setStatus(d.step, NEXT[D.orders.find(o => o.id === d.step).status]);
      if (d.got) { await api.setStatus(d.got, 'delivered'); api.rate ? toast(t('شكرًا، الطلب اتسلّم.'), t('قيّم الطلب'), () => go('rate-' + d.got)) : toast(t('شكرًا، الطلب اتسلّم.')); }
      if (d.pay) { await api.decidePay(d.pay, !!d.ok); toast(d.ok ? t('الرسوم اتأكدت والمنتج ظهر') : t('التحويل اترفض')); }
      if (d.block) { await api.block(d.block, !!d.on); toast(d.on ? t('المنتج اتحظر') : t('اتحفظ')); }
    } catch (e) { toast(errText(e)); }
    b.disabled = false;
  }
});
$('searchForm').addEventListener('submit', e => { e.preventDefault(); go('search'); });
$('q').addEventListener('input', () => { if (route() === 'search') render(); });
for (const id of ['fSort', 'fCond', 'fMin', 'fMax']) $(id).addEventListener('input', render);
$('fClear').addEventListener('click', () => { for (const id of ['fSort', 'fCond', 'fMin', 'fMax']) $(id).value = ''; render(); });
$('oGov').addEventListener('change', render);
$('sellForm').addEventListener('input', e => { if (e.target.id === 'sCat') { renderPics(); } else preview(); });

$('sPhoto').addEventListener('change', async e => {
  const files = [...e.target.files], item = editing, room = api?.maxPhotos - photos.length; if (!files.length || !api?.canUpload) return;
  photoBusy = true; $('sErr').textContent = t('بنرفع الصور…');
  let bad = 0;
  for (const f of files.slice(0, room)) try {
    const bmp = await createImageBitmap(f), k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .82));
    const id = await api.upload(blob); bmp.close();
    if (item !== editing) break;
    photos = [...photos, id]; renderPics();
  } catch { bad++; }
  $('sErr').textContent = item !== editing ? '' : bad ? t('فيه صور ما اترفعتش ({0}). جرّب صور تانية أو اختار شكل جاهز.', bad) : files.length > room ? t('الحد {0} صور لكل منتج، فالباقي ما اتضافش.', api.maxPhotos) : '';
  photoBusy = false; e.target.value = '';
});
$('sellForm').addEventListener('submit', e => {
  e.preventDefault(); if (photoBusy) return;
  const d = draft();
  if (!check('sErr', [['sName', d.name.length > 2, t('اكتب اسم المنتج.')], ['sPrice', d.price > 0, t('اكتب سعر أكبر من صفر.')], ['sOld', !d.old || d.old > d.price, t('السعر قبل الخصم لازم يكون أكبر من السعر الحالي.')], ['sStock', d.stock > 0, t('اكتب كمية 1 أو أكتر.')], ['sSeller', d.seller || api?.kind === 'live', t('اكتب اسم المتجر أو البايع.')], ['sDesc', d.desc.length > 4, t('اكتب وصف قصير للمنتج.')]])) return;
  busy($('sBtn'), 'sErr', async () => {
    const old = editing && mine().find(p => p.id === editing), id = await api.saveListing({ ...old, ...d });
    local.set('seller', d.seller);
    $('sellForm').reset(); $('sSeller').value = d.seller; pick = 'package'; photos = []; editing = ''; renderPics();
    sellLabels();
    const p = find(id); go((p && needsFee(p) ? 'pay-' : 'p-') + id); setTimeout(() => toast(old || !isPaid(p) ? t('اتحفظ') : t('المنتج اتنشر')), 100);
  });
});
document.addEventListener('input', e => { const f = e.target.closest('#rateForm'); if (f) f.dataset.dirty = 1; });
document.addEventListener('submit', e => {
  const f = e.target.closest('#rateForm'); if (!f) return; e.preventDefault();
  const rows = [...f.querySelectorAll('.rate-part')].map(p => ({ listing: p.dataset.key, stars: Number(p.querySelector('input:checked')?.value) || 0, text: p.querySelector('textarea').value.trim() })).filter(r => r.stars || r.text);
  if (!rows.length || rows.some(r => !r.stars)) { $('rErr').textContent = t(rows.length ? 'اختار عدد النجوم مع كل تعليق.' : 'اختار عدد النجوم للمنتج أو للبايع.'); return; }
  busy($('rBtn'), 'rErr', async () => { delete f.dataset.dirty; await api.rate(f.dataset.order, rows); go('account'); setTimeout(() => toast(t('شكرًا، تقييمك اتسجل.')), 100); });
});
$('checkoutForm').addEventListener('submit', e => {
  e.preventDefault();
  const phone = digits($('oPhone').value).replace(/[\s-]/g, '').replace(/^(\+|00)20/, '0');
  if (!check('oErr', [['oName', $('oName').value.trim().length > 2, t('اكتب اسمك.')], ['oPhone', /^01[0125]\d{8}$/.test(phone), t('اكتب رقم موبايل مصري صحيح من 11 رقم.')], ['oAddr', $('oAddr').value.trim().length > 7, t('اكتب العنوان بالتفصيل.')]])) return;
  busy(e.submitter || $('checkoutForm').querySelector('.cta'), 'oErr', async () => {
    await api.placeOrder({ name: $('oName').value.trim(), phone, gov: $('oGov').value, address: $('oAddr').value.trim(), note: $('oNote').value.trim() }, lines());
    cart = {}; local.set('cart', cart); $('checkoutForm').reset(); go('done-ok');
  });
});

$('chatForm').addEventListener('submit', async e => {
  e.preventDefault(); const text = $('chatText').value.trim(), id = chatId; if (!text || $('chatBtn').disabled) return;
  await busy($('chatBtn'), 'chatErr', async () => { await api.send(id, text); if (chatId === id) { $('chatText').value = ''; $('chatErr').textContent = ''; } });
  $('chatText').focus();
});
$('chatText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); $('chatForm').requestSubmit(); } });
$('payForm').addEventListener('submit', e => {
  e.preventDefault(); const id = payFor, ref = $('pRef').value.trim();
  if (!check('pErr', [['pRef', ref.length > 3, t('اكتب رقم عملية التحويل.')]])) return;
  busy($('pBtn'), 'pErr', async () => { await api.submitFee(id, ref); go('account'); setTimeout(() => toast(t('اتبعت، والمنتج هيظهر بعد تأكيد التحويل.')), 100); });
});
$('adminForm').addEventListener('submit', e => {
  e.preventDefault(); const dec = v => v.trim() === '' ? NaN : Number(digits(v).replace(/[٫,]/, '.')), good = n => n >= 0 && n <= 50, rate = dec($('aRate').value), msg = t('النسبة من 0 لحد 50%.');
  const own = CATS.map(c => ['rate-' + c.id, $('rate-' + c.id).value.trim(), c.id]).filter(x => x[1]);
  if (!check('aErr', [['aRate', good(rate), msg], ...CATS.map(c => ['rate-' + c.id, !$('rate-' + c.id).value.trim() || good(dec($('rate-' + c.id).value)), msg])])) return;
  busy($('aBtn'), 'aErr', async () => { await api.saveSettings({ payTo: $('aPay').value.trim(), rate, rates: Object.fromEntries(own.map(x => [x[2], dec(x[1])])), shipNear: num($('aNear').value), shipFar: num($('aFar').value) }); toast(t('اتحفظ')); });
});
document.addEventListener('submit', async e => {
  const f = e.target.closest('.report'); if (!f) return; e.preventDefault();
  const reason = f.reason.value.trim(); if (reason.length < 3) return f.reason.focus();
  if (!ME) return go('account');
  const b = f.querySelector('button'); b.disabled = true;
  try { f.reason.value = ''; await api.report(find(f.dataset.report), reason); toast(t('البلاغ وصل، شكرًا.')); } catch (x) { f.reason.value = reason; toast(errText(x)); }
  b.disabled = false;
});
let signup = false;
function loginLabels() { $('lTitle').textContent = $('lBtn').textContent = t(signup ? 'اعمل حساب' : 'سجّل دخول'); $('lSwitch').textContent = t(signup ? 'عندي حساب' : 'ماعنديش حساب'); $('lNameBox').hidden = !signup; $('lPass').autocomplete = signup ? 'new-password' : 'current-password'; }
$('lSwitch').addEventListener('click', () => { signup = !signup; $('lErr').textContent = ''; loginLabels(); });
$('loginForm').addEventListener('submit', e => {
  e.preventDefault(); const name = $('lName').value.trim(), email = $('lEmail').value.trim(), pass = $('lPass').value;
  if (!check('lErr', [['lName', !signup || (name.length > 1 && name.length <= 40), t('اكتب اسمك أو اسم متجرك.')], ['lEmail', /^\S+@\S+\.\S+$/.test(email), t('اكتب إيميل صحيح.')], ['lPass', pass.length > 7, t('كلمة السر 8 حروف على الأقل.')]])) return;
  busy($('lBtn'), 'lErr', async () => {
    const r = signup ? await api.signUp(name, email, pass) : await api.signIn(email, pass);
    if (r === 'confirm') { signup = false; loginLabels(); $('lErr').textContent = t('بعتنالك إيميل تأكيد. افتحه وبعدين سجّل دخول.'); return; }
    $('loginForm').reset(); if (after) { const a = after; after = ''; go(a); }
  });
});

/* ---------- البداية ---------- */
$('trialNote').hidden = $('sSellerBox').hidden = !!CONFIG.url;
applyLang();
$('langBtn').addEventListener('click', () => {
  lang = lang === 'en' ? 'ar' : 'en'; local.set('lang', lang);
  $('sErr').textContent = $('oErr').textContent = ''; $('toast').classList.remove('on'); $('chips').dataset.r = '';
  applyLang(); shown = ''; renderPics(); render();
});
$('themeBtn').addEventListener('click', () => {
  const v = isDark() ? 'light' : 'dark'; local.set('theme', v); document.documentElement.dataset.theme = v;
});
// اختيار المستخدم يفضل ثابت حتى لو الصفحة المضيفة غيّرت الخلفية
new MutationObserver(() => { const v = local.get('theme', ''); if (v && document.documentElement.dataset.theme !== v) document.documentElement.dataset.theme = v; themeLabel(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', themeLabel);
$('sSeller').value = local.get('seller', '');
render();
}
