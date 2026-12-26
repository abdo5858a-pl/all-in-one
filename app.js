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
D.listings = PRODUCTS.map(p => ({ ...p, sellerId: 'shop', at: 0, on: true }));

const ready = (async () => {
  await null; // نستنى باقي الملف يتعرّف الأول
  try {
    api = await localBackend(sync);
    state = 'ready';
  } catch (e) { console.error(e); state = 'error'; }
  await deepLink(); sync();
})();
// روابط فيها بيانات، بتتشال من العنوان على طول:
// #owner-المفتاح لصاحب التطبيق، و #sub-الحساب-الاسم طلب اشتراك جاي له، و #code-الكود للمشترك
async function deepLink() {
  const m = /^(owner|sub|code)-(.+)$/.exec(route()); if (!m) return;
  const show = r => { history.replaceState(history.state, '', '#' + r); render(); };
  if (m[1] === 'owner') { const ok = await api?.unlock(m[2]); filled = false; show(ok ? 'admin' : 'home'); }
  else if (m[1] === 'sub') {
    if (!api?.admin) return show('home');
    const [, acc, name] = /^([^-]*)-?(.*)$/.exec(m[2]); $('cAcc').value = acc; try { $('cName').value = decodeURIComponent(name); } catch { }
    show('admin'); $('makeForm').scrollIntoView({ block: 'center' });
  } else { $('uCode').value = m[2]; show('subscribe'); }
}
function sync() {
  if (api) { D = api.data; ME = api.me; $('photoBox').hidden = !api.canUpload; sellLabels(); if (editing !== null && $('pics').innerHTML) renderPics(); }
  refresh();
}

const all = () => D.listings.filter(p => !p.paused && !p.blocked && p.on);
const find = id => D.listings.find(p => p.id === id);
const isMine = p => !!ME && p.sellerId === ME.id;
const mine = () => D.listings.filter(isMine);
const off = p => p.old > p.price ? Math.round((1 - p.price / p.old) * 100) : 0;
const lines = () => Object.entries(cart).map(([id, qty]) => ({ p: find(id), qty })).filter(l => l.p && !l.p.paused && !l.p.blocked && l.p.on && !isMine(l.p) && l.p.stock > 0).map(l => ({ p: l.p, qty: Math.min(l.qty, l.p.stock) }));
const subtotal = () => lines().reduce((s, l) => s + l.p.price * l.qty, 0);
const parcels = () => new Set(lines().map(l => l.p.sellerId + '|' + (l.p.demo ? l.p.seller : ''))).size;
const shipping = gov => (NEAR.includes(gov) ? D.settings.shipNear : D.settings.shipFar) * parcels();
const unread = conv => D.msgs.filter(m => !m.read && m.from !== ME?.id && (!conv || m.conv === conv)).length;
const newSales = () => D.orders.filter(o => o.seller === ME?.id && o.status === 'placed').length;

/* ---------- قطع الواجهة ---------- */
const src = p => p.photo && api ? esc(api.photoUrl(p.photo)) : 'img/' + (/^[a-z_]+$/.test(p.img) ? p.img : 'package') + '.webp';
const pic = p => `<div class="pic tint" style="--t:${catOf(p.cat).tint}"><img src="${src(p)}" alt="" ${p.photo ? 'class="photo"' : ''} loading="lazy"></div>`;
const heart = '<svg viewBox="0 0 24 24"><path d="M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7.3 4.2 4.2 0 0 1 20 9.2C20 15 12 20 12 20z"/></svg>';
const starsHtml = n => `<span class="rated" role="img" aria-label="${t('{0} من 5 نجوم', n)}"><span aria-hidden="true">${'★'.repeat(Math.round(n))}<i>${'★'.repeat(5 - Math.round(n))}</i></span></span>`;
const about = f => { const rs = (D.reviews || []).filter(f); return { rs, n: rs.length, avg: Math.round(rs.reduce((s, r) => s + r.stars, 0) / rs.length * 10) / 10 }; };
const ofItem = p => about(r => r.listing === p.id), ofSeller = p => about(r => !r.listing && r.seller === sellerKey(p.sellerId, p.seller));
const avgHtml = a => a.n ? `<span class="avg">${starsHtml(a.avg)} ${a.avg} (${a.n})</span>` : '';
const reviewList = a => a.rs.map(r => `<li><p>${starsHtml(r.stars)} <b>${esc(r.name)}</b> <span class="meta">${day(r.at)}</span></p>${r.text ? `<p>${esc(r.text)}</p>` : ''}${api?.admin ? `<button class="link danger" data-unrate="${esc(r.id)}">${t('احذف التقييم')}</button>` : ''}</li>`).join('');
const priceHtml = p => `<div class="price"><span>${money(p.price)}</span>${off(p) ? `<s>${Number(p.old).toLocaleString('en-US')}</s>` : ''}</div>`;
const favBtn = p => `<button class="fav" data-fav="${p.id}" aria-pressed="${favs.includes(p.id)}" aria-label="${t('المفضلة')}: ${esc(nm(p))}">${heart}</button>`;
const card = p => `<article class="card"><a href="#p-${p.id}">${pic(p)}<h3>${esc(nm(p))}</h3>${priceHtml(p)}<div class="meta">${p.cond === 'used' ? t('مستعمل') + t('، ') : ''}${esc(t(p.city))}</div>${avgHtml(ofItem(p))}</a>${off(p) ? `<span class="off">${t('خصم {0}%', off(p))}</span>` : ''}${favBtn(p)}<button class="add" data-add="${p.id}" aria-label="${t('أضف للسلة')}: ${esc(nm(p))}" ${p.stock > 0 && !isMine(p) ? '' : 'disabled'}>${isMine(p) ? t('منتجك') : p.stock > 0 ? t('أضف للسلة') : t('خلصت الكمية')}</button></article>`;
const empty = (img, text, href, label) => `<div class="empty"><img src="img/${img}.webp" alt=""><p>${text}</p>${href ? `<a class="cta" href="${href}">${label}</a>` : ''}</div>`;
const qtyHtml = (id, q, max) => `<span class="qty"><button data-q="${id}" data-d="1" aria-label="${t('زوّد')}" ${q >= max ? 'disabled' : ''}>+</button><b>${q}</b><button data-q="${id}" data-d="-1" aria-label="${t('قلّل')}" ${q <= 1 ? 'disabled' : ''}>−</button></span>`;
const totals = gov => { const s = subtotal(); return `<div><span>${t('المنتجات')}</span><b>${money(s)}</b></div>` + (gov ? `<div><span>${t('الشحن إلى {0}', esc(t(gov)))}${parcels() > 1 ? ` (${t('{0} بايعين', parcels())})` : ''}</span><b>${money(shipping(gov))}</b></div><div class="tot"><span>${t('الإجمالي')}</span><span>${money(s + shipping(gov))}</span></div>` : `<div class="soft"><span>${t('الشحن بيتحسب حسب المحافظة')}</span></div>`); };
const subbed = () => !!ME && ME.end > Date.now();   // الاشتراك شغال
const may = role => !needsSub(role) || subbed();
const subState = () => t(subbed() ? 'اشتراكك شغال لحد {0}.' : ME.end && SUB.who !== 'none' ? needsSub('sellers') ? 'اشتراكك خلص، ومنتجاتك مش ظاهرة للناس.' : 'اشتراكك خلص.'
  : { sellers: 'الشراء مجاني. عشان تعرض منتجات محتاج اشتراك.', buyers: 'عرض المنتجات مجاني. عشان تطلب محتاج اشتراك.', all: 'عشان تبيع أو تشتري محتاج اشتراك.', none: 'البيع والشراء مجاني دلوقتي، ومش محتاج اشتراك.' }[SUB.who], ME.end ? day(ME.end) : '');

let toastTimer;
function toast(text, label, fn, ms = 5000) {
  const t = $('toast'); t.textContent = text;
  if (label) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { t.classList.remove('on'); fn(); }; t.append(b); }
  t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}

/* ---------- الصفحات ---------- */
const SHELF = [['couch-and-lamp', 200, 'xs'], ['laptop', 150], ['teddy-bear', 165], ['bicycle', 185, 'xs'], ['handbag', 130], ['headphone', 150], ['dress', 175, 'xs'], ['camera-with-flash', 125], ['guitar', 190, 'xs'], ['potted-plant', 150]];
const views = {
  home() {
    const deals = all().filter(off).sort((a, b) => off(b) - off(a)).slice(0, 5), used = all().filter(p => p.cond === 'used').slice(0, 5);
    const fresh = all().filter(p => !p.demo).slice(0, 5);
    const row = (title, h, items) => items.length ? `<section class="wrap"><div class="head"><h2>${title}</h2><a href="${h}">${t('شوف الكل')}</a></div><div class="grid">${items.map(card).join('')}</div></section>` : '';
    return `<section class="hero"><div class="in"><h1>${t('كل اللي محتاجه في مكان واحد')}</h1><p>${t('{0} قسم من الموبايلات للأثاث للسوبر ماركت، اشتري منهم أو اعرض منتجك.', CATS.length)}</p>
      <div class="acts"><a class="cta" href="#all">${t('ابدأ التسوق')}</a><a class="ghost" href="#sell">${t('بيع منتجك')}</a></div>
      <div class="shelf">${SHELF.map(([id, w, c]) => { const p = PRODUCTS.find(p => p.id === id); return `<a href="#cat-${p.cat}" class="${c || ''}" style="width:${w}px"><img src="img/${p.img}.webp" alt="${t(catOf(p.cat).name)}"></a>`; }).join('')}</div></div></section>
      <section class="wrap"><h2>${t('الأقسام')}</h2><div class="cats">${CATS.map(c => `<a class="tint" style="--t:${c.tint}" href="#cat-${c.id}"><img src="img/${c.img}.webp" alt="">${t(c.name)}</a>`).join('')}</div></section>
      ${row(t('وصل جديد'), '#all', fresh)}${row(t('أكبر الخصومات'), '#deals', deals)}
      <section class="sellband"><div class="wrap"><img src="img/package.webp" alt=""><div><h2>${t('عندك حاجة مش محتاجها؟')}</h2><p>${t('صوّرها، حدد سعرها، وانشرها في القسم المناسب.')}</p><a class="cta" href="#sell">${t('اعرض منتجك')}</a></div></div></section>
      ${row(t('مستعمل بحالة كويسة'), '#used', used)}`;
  },
  product(id) {
    const p = find(id);
    if (!p) return `<section class="wrap">${state === 'loading' ? `<p role="status">${t('بنحمّل المنتج…')}</p>` : empty('package', t('المنتج ده مش موجود أو اتشال.'), '#all', t('كل المنتجات'))}</section>`;
    const c = catOf(p.cat), rel = all().filter(x => x.cat === p.cat && x.id !== p.id).slice(0, 5), own = isMine(p), rItem = ofItem(p), rSeller = ofSeller(p);
    return `<section class="wrap"><div class="product">${gallery(p)}<div class="info"><a href="#cat-${c.id}">${t(c.name)}</a><h1>${esc(nm(p))}</h1>${avgHtml(rItem)}${priceHtml(p)}<p>${esc(ds(p))}</p>
      <dl class="facts"><dt>${t('الحالة')}</dt><dd>${p.cond === 'used' ? t('مستعمل') : t('جديد')}</dd><dt>${t('المتاح')}</dt><dd>${p.stock > 0 ? p.stock : t('خلصت الكمية')}</dd><dt>${t('المكان')}</dt><dd>${esc(t(p.city))}</dd><dt>${t('البايع')}</dt><dd>${esc(t(p.seller))} ${avgHtml(rSeller)}</dd></dl>
      ${own && !p.on ? `<p class="note">${t('المنتج مش ظاهر للناس لأن اشتراكك مش شغال.')}</p><a class="cta" href="#subscribe">${t('فعّل الاشتراك')}</a>` : ''}${p.blocked ? `<p class="note">${t('المنتج ده موقوف من إدارة التطبيق.')}</p>` : ''}<div class="acts">${own ? `<a class="cta" href="#edit-${p.id}">${t('عدّل المنتج')}</a>` : `<button class="cta" data-add="${p.id}" ${p.stock > 0 ? '' : 'disabled'}>${t('أضف للسلة')}</button><button class="ghost" data-chat="${p.id}">${t('كلّم البايع')}</button>`}<button class="ghost" data-fav="${p.id}" data-text aria-pressed="${favs.includes(p.id)}">${favs.includes(p.id) ? t('شيل من المفضلة') : t('ضيف للمفضلة')}</button></div>${own ? '' : `<form class="report" data-report="${p.id}"><details><summary>${t('بلّغ عن المنتج')}</summary><label>${t('إيه المشكلة؟')}<input name="reason" maxlength="300"></label><button class="ghost">${t('ابعت البلاغ')}</button></details></form>`}${api?.admin ? `<button class="link danger" data-block="${p.id}" data-on="${p.blocked ? '' : 1}">${p.blocked ? t('رجّع المنتج') : t('احظر المنتج')}</button>` : ''}</div></div>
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
  cart() {
    const ls = lines();
    if (!ls.length) return `<section class="wrap"><h1>${t('السلة')}</h1>${empty('shopping_cart', t('السلة فاضية.'), '#all', t('ابدأ التسوق'))}</section>`;
    return `<section class="wrap"><h1>${t('السلة')}</h1><div class="two"><div>${ls.map(({ p, qty }) => `<div class="line"><a href="#p-${p.id}" aria-hidden="true" tabindex="-1">${pic(p)}</a><div><h3><a href="#p-${p.id}">${esc(nm(p))}</a></h3><div class="meta">${t('البايع')}: ${esc(t(p.seller))}</div>${qtyHtml(p.id, qty, p.stock)}</div><div class="end"><b>${money(p.price * qty)}</b><button class="link" data-del="${p.id}">${t('شيل من السلة')}</button></div></div>`).join('')}</div>
      <aside class="sum">${totals()}<a class="cta" href="#checkout">${t('إتمام الطلب')}</a></aside></div></section>`;
  },
  account() {
    const fv = favs.map(find).filter(p => p && !p.paused && !p.blocked && p.on), bought = D.orders.filter(o => o.buyer === ME.id), sold = D.orders.filter(o => o.seller === ME.id), my = mine();
    const block = (title, body) => `<div class="block"><h2>${title}</h2>${body}</div>`, none = s => `<p class="soft">${s}</p>`;
    return `<section class="wrap"><div class="head"><h1>${esc(ME.name)}</h1><div class="acts">${api.admin ? `<a class="cta" href="#admin">${t('لوحة التحكم')}</a>` : ''}<a class="ghost" href="#messages">${t('الرسائل')}${unread() ? ` (${unread()})` : ''}</a>${canInstall() ? `<button class="ghost" data-install>${t('ثبّت التطبيق')}</button>` : ''}<button class="ghost" data-out>${t('خروج')}</button></div></div>
      <div class="note subline"><span>${subState()}</span>${SUB.who === 'none' ? '' : `<a class="link" href="#subscribe">${t(ME.end ? 'جدّد الاشتراك' : 'اشترك')}</a>`}</div>
      <p class="soft small">${t('بياناتك محفوظة على المتصفح ده بس، ومش هتظهر على جهاز تاني.')}</p>
      ${sold.length ? block(t('طلبات جاية لك'), sold.map(o => orderCard(o, true)).join('')) : ''}
      ${block(t('منتجاتي المعروضة'), (my.length ? my.map(p => `<div class="line"><a href="#p-${p.id}" aria-hidden="true" tabindex="-1">${pic(p)}</a><div><h3><a href="#p-${p.id}">${esc(nm(p))}</a></h3><div class="meta">${money(p.price)}${t('، ')}${p.blocked ? t('محظور') : p.paused ? t('موقوف') : !p.on ? t('مختفي لحد ما تفعّل الاشتراك') : t('معروض للبيع')}</div></div><div class="end"><a class="link" href="#edit-${p.id}">${t('تعديل')}</a><button class="link" data-pause="${p.id}">${p.paused ? t('رجّعه للعرض') : t('وقّف العرض')}</button><button class="link danger" data-rm="${p.id}">${t('حذف')}</button></div></div>`).join('') : none(t('لسه ما عرضتش منتجات.'))) + `<p style="margin-top:16px"><a class="cta" href="#sell">${t('اعرض منتج جديد')}</a></p>`)}
      ${block(t('طلباتي'), bought.length ? bought.map(o => orderCard(o, false)).join('') : none(t('لسه ما عملتش طلبات.')))}
      ${block(t('المفضلة'), fv.length ? `<div class="grid">${fv.map(card).join('')}</div>` : none(t('دوس على القلب في أي منتج عشان تلاقيه هنا.')))}</section>`;
  },
  messages() {
    const cs = D.convs.map(c => ({ c, last: D.msgs.filter(m => m.conv === c.id).at(-1) })).filter(x => x.last).sort((a, b) => b.last.at - a.last.at);
    return `<section class="wrap"><h1>${t('الرسائل')}</h1>${cs.length ? cs.map(({ c, last }) => `<a class="conv" href="#chat-${c.id}">${pic(find(c.listing) || { img: 'package', cat: '' })}<span><b>${esc(t(other(c)))}</b><span class="meta">${esc(convName(c))}</span><span class="last">${last.from === ME.id ? t('إنت: ') : ''}${esc(last.auto ? t(last.text) : last.text)}</span></span>${unread(c.id) ? `<i class="dot">${unread(c.id)}</i>` : ''}</a>`).join('') : empty('mobile_phone', t('مفيش رسائل لسه. افتح أي منتج ودوس "كلّم البايع".'), '#all', t('كل المنتجات'))}</section>`;
  },
  done() {
    return `<section class="wrap">${empty('delivery_truck', `<strong>${t('طلبك اتسجل')}</strong><br>${t('البايع هيشوف طلبك ويأكده، والدفع كاش عند الاستلام.')}<br><span class="soft">${t('دي نسخة تجريبية، فمفيش شحنة حقيقية هتوصل.')}</span>`, '#account', t('شوف طلباتي'))}</section>`;
  }
};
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
  const html = ms.map(m => `<li class="${m.from === ME.id ? 'me' : ''}"><p>${esc(m.auto ? t(m.text) : m.text)}</p><time>${new Date(m.at).toLocaleString(lang === 'en' ? 'en-GB' : 'ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</time></li>`).join('') || `<li class="soft">${t('ابدأ الكلام واسأل عن المنتج أو التوصيل.')}</li>`;
  if (html !== shown) { $('chatLog').innerHTML = shown = html; $('chatLog').scrollTop = 1e9; }
  if (unread(id) && !document.hidden) api.markRead(id).catch(() => { });
  return true;
}

/* ---------- الاشتراك ---------- */
const siteUrl = () => location.origin + location.pathname;
const waUrl = (to, text) => 'https://wa.me/' + to + '?text=' + encodeURIComponent(text);
function renderSub() {
  $('uState').textContent = subState(); $('uMore').hidden = SUB.who === 'none';
  $('uPrice').textContent = SUB.price ? t('{0} كل {1} يوم', money(SUB.price), SUB.days) : t('الاشتراك مدته {0} يوم.', SUB.days);
  $('uAcc').textContent = showAcc(ME.id); $('uName').textContent = ME.name;
  $('uAsk').hidden = !SUB.whatsapp; $('uNone').hidden = !!SUB.whatsapp;
  // نص الطلب بالعربي دايمًا لأنه رايح لصاحب التطبيق، والرابط بيفتحله توليد الكود جاهز
  $('uAsk').href = waUrl(SUB.whatsapp, `أهلًا، عايز أشترك في All in One.\nاسم المستخدم: ${ME.name}\nرقم الحساب: ${showAcc(ME.id)}\n\nلصاحب التطبيق، افتح الرابط ده عشان تولّد الكود:\n${siteUrl()}#sub-${ME.id}-${encodeURIComponent(ME.name)}`);
}
$('codeForm').addEventListener('submit', e => {
  e.preventDefault(); const code = $('uCode').value.trim();
  if (!check('uErr', [['uCode', code.length > 9, t('اكتب الكود اللي وصلك.')]])) return;
  busy($('uBtn'), 'uErr', async () => { const end = await api.redeem(code); $('uCode').value = ''; go('account'); setTimeout(() => toast(t('الاشتراك اتفعّل لحد {0}.', day(end)), t(needsSub('sellers') ? 'اعرض منتج' : 'ابدأ التسوق'), () => go(needsSub('sellers') ? 'sell' : 'all')), 100); });
});

/* ---------- لوحة صاحب التطبيق ---------- */
let filled = false;
function renderAdmin() {
  if (!api?.admin || !D.stats) return false;
  const s = D.stats;
  $('aStats').innerHTML = [['دخل الاشتراكات', money(s.income)], ['أكواد اتولّدت', s.codes], ['مبيعات اتسلّمت', money(s.delivered)], ['طلبات', s.orders], ['منتجات معروضة', s.listings], ['حسابات', s.users]].map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${v}</dd></div>`).join('');
  $('aCodes').innerHTML = D.codes.length ? D.codes.map(c => `<div class="order"><header><span>${esc(c.name)}</span><span>${money(c.paid)}</span></header><p class="soft">${t('حساب')} <bdi dir="ltr">${showAcc(esc(c.acc))}</bdi>${t('، ')}${day(c.at)}</p><p class="code" dir="ltr">${esc(c.code)}</p><div class="acts start"><a class="cta" href="${esc(waUrl('', codeText(c)))}" target="_blank" rel="noopener">${t('ابعته على واتساب')}</a><button class="ghost" data-copy="${esc(c.code)}">${t('انسخ الكود')}</button></div></div>`).join('') : `<p class="soft">${t('لسه ما ولّدتش أكواد.')}</p>`;
  $('aReports').innerHTML = D.reports.length ? D.reports.map(r => `<div class="order"><header><a href="#p-${esc(r.listing)}">${esc(r.listingName)}</a><span>${day(r.at)}</span></header><p>${esc(r.reason)}</p><div class="acts start"><button class="cta" data-block="${esc(r.listing)}" data-on="1">${t('احظر المنتج')}</button><button class="link" data-block="${esc(r.listing)}" data-on="">${t('البلاغ مش صحيح')}</button></div></div>`).join('') : `<p class="soft">${t('مفيش بلاغات.')}</p>`;
  if (!filled) { filled = true; fillSub(); nextFile(); $('aNear').value = D.settings.shipNear; $('aFar').value = D.settings.shipFar; }
  return true;
}

// التغيير بيتكتب في ملف جديد على جيت هب، وصاحب المستودع هو اللي بيحفظه من هناك
let fileNo = 0, waiting = 0;
function fillSub() { $('gWa').value = SUB.whatsapp; $('gPrice').value = SUB.price || ''; $('gDays').value = SUB.days; $('gWho').value = SUB.who; $('cPaid').value = SUB.price || ''; delete $('subForm').dataset.dirty; }
$('subForm').addEventListener('input', () => { $('subForm').dataset.dirty = 1; });
async function nextFile() {
  fileNo = await api.loadSettings() + 1;
  if (!$('subForm').dataset.dirty) fillSub();
  // القايمة من جيت هب نفسه أحدث من الموقع لو فيه تغيير لسه بيتنشر
  try { const r = await fetch(`https://api.github.com/repos/${REPO}/contents/settings`); if (r.ok) fileNo = Math.max(fileNo, ...(await r.json()).map(f => parseInt(f.name) + 1 || 0)); } catch { }
}
async function watchFile(n) {
  clearTimeout(waiting);
  for (let i = 0; i < 40; i++) {
    await new Promise(r => { waiting = setTimeout(r, 15000); });
    if (await api.loadSettings() >= n) { filled = false; $('gState').textContent = t('التغيير وصل لكل الناس.'); render(); return; }
  }
}
$('subForm').addEventListener('submit', e => {
  e.preventDefault(); const wa = digits($('gWa').value).replace(/\D/g, '').replace(/^00/, '').replace(/^0(?=1\d{9}$)/, '20'), days = num($('gDays').value), price = num($('gPrice').value);
  if (!check('gErr', [['gWa', !wa || (/^[1-9]\d{7,14}$/.test(wa)), t('اكتب رقم واتساب صحيح، ولو مش مصري ابدأ بكود الدولة.')], ['gPrice', price >= 0, t('اكتب سعر صحيح.')], ['gDays', days >= 1 && days <= 366, t('المدة من يوم لحد 366 يوم.')]])) return;
  const text = JSON.stringify({ whatsapp: wa, price, days, who: $('gWho').value }, null, 2) + '\n';
  navigator.clipboard?.writeText(text).catch(() => { });
  $('gLink').href = `https://github.com/${REPO}/new/main/settings?filename=${fileNo || 1}.json&value=${encodeURIComponent(text)}`;
  $('gText').textContent = text; $('gNext').hidden = false; $('gState').textContent = ''; $('gNext').scrollIntoView({ block: 'center' });
});
$('gLink').addEventListener('click', () => { $('gState').textContent = t('بعد ما تحفظ هناك، التغيير بيوصل خلال دقيقة أو اتنين. سيب الصفحة دي مفتوحة وهقولك لما يوصل.'); watchFile(fileNo); });
const codeText = c => `أهلًا ${c.name}، ده كود اشتراكك في All in One:\n\n${c.code}\n\nافتح الرابط ده وإنت مسجّل دخول باسم ${c.name}، والكود هيتكتب لوحده:\n${siteUrl()}#code-${c.code}\n\nالكود بيشتغل لحسابك إنت بس، وفعّله خلال 7 أيام.`;
// رسالة المشترك لو اتلصقت كاملة في أي خانة، بناخد منها الاسم ورقم الحساب
for (const id of ['cName', 'cAcc']) $(id).addEventListener('paste', e => {
  const m = /اسم المستخدم:\s*(\S+)[\s\S]*?رقم الحساب:\s*([A-Za-z0-9-]+)/.exec(e.clipboardData?.getData('text') || ''); if (!m) return;
  e.preventDefault(); $('cName').value = m[1]; $('cAcc').value = m[2];
});
$('makeForm').addEventListener('submit', e => {
  e.preventDefault(); const name = $('cName').value.trim(), acc = cleanAcc($('cAcc').value);
  if (!check('cErr', [['cName', nameOk(name), t('اكتب اسم المستخدم زي ما هو في رسالته.')], ['cAcc', /^[A-Z2-9]{10}$/.test(acc), t('رقم الحساب 10 حروف وأرقام. انسخه من رسالته.')]])) return;
  busy($('cBtn'), 'cErr', async () => { await api.makeCode(acc, name, num($('cPaid').value)); $('cName').value = $('cAcc').value = ''; toast(t('الكود جاهز. ابعته للمشترك.')); $('aCodes').scrollIntoView({ block: 'center' }); });
});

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
  $('listGrid').innerHTML = items.length ? items.map(card).join('') : empty('package', t('مفيش منتجات بالمواصفات دي. جرّب كلمة تانية أو امسح الفلاتر.'));
}

/* ---------- نموذج البيع ---------- */
let pick = 'package', photos = [], editing = '', photoBusy = false;
const draft = () => ({ name: $('sName').value.trim(), cat: $('sCat').value, price: num($('sPrice').value), old: num($('sOld').value), cond: $('sCond').value, stock: num($('sStock').value), city: $('sCity').value, seller: $('sSeller').value.trim(), desc: $('sDesc').value.trim(), img: pick, photos, photo: photos[0] || '' });
function preview() {
  const d = draft();
  $('sPrev').innerHTML = `<article class="card">${pic(d)}<h3>${esc(d.name || t('اسم المنتج'))}</h3>${priceHtml(d)}<div class="meta">${d.cond === 'used' ? t('مستعمل') + t('، ') : ''}${esc(t(d.city))}</div>${off(d) ? `<span class="off">${t('خصم {0}%', off(d))}</span>` : ''}</article>`;
  $('sBtn').textContent = t(editing ? 'احفظ التعديل' : 'انشر المنتج');
}
function renderPics() {
  const max = api?.maxPhotos || 1;
  $('photoList').innerHTML = api ? photos.map((id, i) => `<span class="thumb"><button type="button" data-main="${i}" aria-pressed="${!i}" aria-label="${t('خلي الصورة {0} هي الأساسية', i + 1)}"><img src="${esc(api.photoUrl(id))}" alt=""></button>${i || max < 2 ? '' : `<b>${t('الأساسية')}</b>`}<button type="button" class="drop" data-drop="${i}" aria-label="${t('شيل الصورة {0}', i + 1)}">×</button></span>`).join('') : '';
  $('photoAdd').hidden = photos.length >= max;
  $('photoHint').textContent = max > 1 ? photos.length > 1 ? t('دوس على أي صورة عشان تبقى الأساسية.') : t('لحد {0} صور.', max) : '';

  const imgs = ['package', ...PRODUCTS.filter(p => p.cat === $('sCat').value).map(p => p.img)];
  if (!imgs.includes(pick)) pick = imgs[1] || 'package';
  $('pics').innerHTML = imgs.map(i => `<button type="button" data-pick="${i}" aria-pressed="${i === pick && !photos.length}" aria-label="${i === 'package' ? t('كرتونة') : esc(nm(PRODUCTS.find(p => p.img === i)))}"><img src="img/${i}.webp" alt=""></button>`).join('');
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
const ERR = { unavailable: 'فيه منتج في السلة خلص أو اتغيّر. راجع السلة وجرّب تاني.', no_sub: 'اشتراكك مش شغال، فعّله الأول.', user_taken: 'الاسم ده مستخدم على الجهاز ده. سجّل دخول أو اختار اسم تاني.', bad_login: 'اسم المستخدم أو كلمة المرور غلط، أو الحساب معمول على جهاز تاني.', code_bad: 'الكود مش صحيح. انسخه كامل زي ما وصلك.', code_other: 'الكود ده لحساب تاني.', code_used: 'الكود ده اتفعّل قبل كده.', code_old: 'الكود عدّى عليه أكتر من 7 أيام. اطلب كود جديد.' };
const errText = e => t(ERR[e?.code] || ERR[e?.message] || 'الحفظ ما نجحش، جرّب تاني.');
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
  const r = route(), list = isList(r), gated = /^(sell|subscribe|account|messages|checkout|(edit|chat|done|rate)-.+)$/.test(r) && !(r === 'checkout' && !lines().length);
  let show = 'view', html = '';
  if (list) { show = 'listView'; renderList(r); }
  else if (r === 'admin' && renderAdmin()) show = 'adminView';
  else if (gated && !ME) { if (state === 'ready') show = 'loginView'; else html = `<section class="wrap"><p role="status">${state === 'loading' ? t('بنحمّل بياناتك…') : t('مش قادرين نوصل للبيانات. اتأكد من الاتصال وافتح الصفحة تاني.')}</p></section>`; }
  else if (r === 'subscribe' || (r === 'sell' && !may('sellers')) || (r === 'checkout' && !may('buyers'))) { show = 'subView'; renderSub(); }
  else if (r === 'sell' || (r.startsWith('edit-') && mine().some(p => p.id === r.slice(5)))) { show = 'sellView'; openSell(r.startsWith('edit-') ? r.slice(5) : ''); }
  else if (r === 'checkout' && lines().length) { show = 'checkoutView'; $('oSum').innerHTML = lines().map(l => `<div><span>${esc(nm(l.p))} × ${l.qty}</span><span>${money(l.p.price * l.qty)}</span></div>`).join('') + totals($('oGov').value); }
  else if (r.startsWith('chat-') && renderChat(r.slice(5))) show = 'chatView';
  else if (r.startsWith('rate-') && D.orders.some(o => o.id === r.slice(5) && o.buyer === ME.id && o.status === 'delivered')) html = views.rate(r.slice(5));
  else html = r.startsWith('p-') ? views.product(r.slice(2)) : r.startsWith('done-') ? views.done() : r === 'cart' || r === 'checkout' ? views.cart() : /^(messages|chat-)/.test(r) ? views.messages() : /^(account|edit-|rate-)/.test(r) ? views.account() : views.home();
  for (const id of ['view', 'listView', 'loginView', 'sellView', 'checkoutView', 'chatView', 'subView', 'adminView']) $(id).hidden = id !== show;
  if (show === 'view') {
    // بلاغ بيتكتب دلوقتي: ما نمسحوش لو وصل تحديث
    const w = document.querySelector('.report input'), key = [r, ME?.id, lang].join('|');
    if (!((w && w === document.activeElement && w.value || document.querySelector('#rateForm[data-dirty]')) && $('view').dataset.r === key)) $('view').innerHTML = html;
    $('view').dataset.r = key;
  }
  if (show !== 'chatView') chatId = ''; if (show !== 'adminView') filled = false;
  const badge = (id, n) => { $(id).textContent = n; $(id).hidden = !n; };
  badge('count', lines().reduce((s, l) => s + l.qty, 0)); badge('msgCount', unread()); badge('accCount', ME ? newSales() : 0);
  const cur = list || r.startsWith('p-') ? 'all' : /^(sell|edit-)/.test(r) ? 'sell' : /^(cart|checkout)$/.test(r) ? 'cart' : /^(account|subscribe|done-|admin|rate-)/.test(r) ? 'account' : /^(messages|chat-)/.test(r) ? 'messages' : 'home';
  document.querySelectorAll('#nav a, #msgLink').forEach(a => a.dataset.n === cur ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  $('backBar').hidden = r === 'home'; $('main').classList.toggle('sub', r !== 'home');
  $('installBox').hidden = !canInstall();
  $('lAdmin').hidden = !api?.admin;
}
// إعادة رسم بعد تغيير البيانات من غير ما نضيّع مكان المؤشر
function refresh() {
  const a = document.activeElement, key = a && ['data-q', 'data-fav', 'data-add', 'data-pause', 'data-shot'].find(k => a.hasAttribute?.(k));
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
  if (/^(owner|sub|code)-/.test(route())) return deepLink();
  scrolls[step] = scrollY;
  const known = history.state?.step; if (known == null) { step++; mark(); delete scrolls[step]; } else step = known;
  $('toast').classList.remove('on'); render(); scrollTo(0, known == null ? 0 : scrolls[step] || 0); $('main').focus({ preventScroll: true });
});
$('backBtn').addEventListener('click', () => { if (step > 0) history.back(); else go('home'); });

/* ---------- صور المنتج في صفحته ---------- */
let shot = {}, touchX = null;
function gallery(p) {
  const ph = photosOf(p); if (ph.length < 2 || !api) return pic(p);
  const i = shot.id === p.id ? Math.min(shot.i, ph.length - 1) : 0;
  return `<div class="gallery" data-n="${ph.length}" data-i="${i}">${pic({ ...p, photo: ph[i] })}<div class="scroll shots">${ph.map((id, j) => `<button data-shot="${j}" aria-pressed="${i === j}" aria-label="${t('الصورة {0} من {1}', j + 1, ph.length)}"><img src="${esc(api.photoUrl(id))}" alt=""></button>`).join('')}</div></div>`;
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
  else if (d.lock !== undefined) { api.lock(); go('home'); toast(t('اتخفت من الجهاز ده. افتح الرابط الخاص بيك عشان ترجع.')); }
  else if ('out' in d) { await api.signOut(); go('home'); }
  else if (d.copy) { try { await navigator.clipboard.writeText(d.copy); toast(t('اتنسخ')); } catch { toast(t('النسخ ما نجحش. علّم على الكود وانسخه.')); } }
  else if (d.chat || d.pause || d.rm || d.cancel || d.step || d.got || d.block || d.unrate) {
    b.disabled = true;
    try {
      await ready;
      if (d.chat) { if (!ME) { after = 'p-' + d.chat; go('account'); } else go('chat-' + await api.openConv(find(d.chat))); }
      if (d.pause) { const p = find(d.pause); await api.saveListing({ ...p, paused: !p.paused }); }
      if (d.rm) {
        await api.removeListing(d.rm); toast(t('المنتج اتحذف'), t('رجّعه'), () => api.restoreListing(d.rm).catch(e => toast(errText(e))));
      }
      if (d.unrate) { await api.removeReview(d.unrate); toast(t('التقييم اتحذف')); }
      if (d.cancel) { await api.setStatus(d.cancel, 'cancelled'); toast(t('الطلب اتلغى')); }
      if (d.step) await api.setStatus(d.step, NEXT[D.orders.find(o => o.id === d.step).status]);
      if (d.got) { await api.setStatus(d.got, 'delivered'); toast(t('شكرًا، الطلب اتسلّم.'), t('قيّم الطلب'), () => go('rate-' + d.got)); }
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
  if (!check('sErr', [['sName', d.name.length > 2, t('اكتب اسم المنتج.')], ['sPrice', d.price > 0, t('اكتب سعر أكبر من صفر.')], ['sOld', !d.old || d.old > d.price, t('السعر قبل الخصم لازم يكون أكبر من السعر الحالي.')], ['sStock', d.stock > 0, t('اكتب كمية 1 أو أكتر.')], ['sSeller', d.seller, t('اكتب اسم المتجر أو البايع.')], ['sDesc', d.desc.length > 4, t('اكتب وصف قصير للمنتج.')]])) return;
  busy($('sBtn'), 'sErr', async () => {
    const old = editing && mine().find(p => p.id === editing), id = await api.saveListing({ ...old, ...d });
    local.set('seller', d.seller);
    $('sellForm').reset(); $('sSeller').value = d.seller; pick = 'package'; photos = []; editing = ''; renderPics();
    sellLabels();
    go('p-' + id); setTimeout(() => toast(t(old ? 'اتحفظ' : 'المنتج اتنشر')), 100);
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
$('adminForm').addEventListener('submit', e => {
  e.preventDefault();
  busy($('aBtn'), 'aErr', async () => { await api.saveSettings({ shipNear: num($('aNear').value), shipFar: num($('aFar').value) }); toast(t('اتحفظ')); });
});
document.addEventListener('submit', async e => {
  const f = e.target.closest('.report'); if (!f) return; e.preventDefault();
  const reason = f.reason.value.trim(); if (reason.length < 3) return f.reason.focus();
  if (!ME) return go('account');
  const b = f.querySelector('button'); b.disabled = true;
  try { f.reason.value = ''; await api.report(find(f.dataset.report), reason); toast(t('البلاغ وصل، شكرًا.')); } catch (x) { f.reason.value = reason; toast(errText(x)); }
  b.disabled = false;
});
// اسم المستخدم: من 3 لـ 20 حرف عربي أو إنجليزي أو أرقام، من غير مسافات
const nameOk = n => /^[\p{L}\p{M}\p{N}_.]{3,20}$/u.test(n);
let signup = false;
function loginLabels() { $('lTitle').textContent = $('lBtn').textContent = t(signup ? 'اعمل حساب' : 'سجّل دخول'); $('lSwitch').textContent = t(signup ? 'عندي حساب' : 'ماعنديش حساب'); $('lRules').hidden = !signup; $('lPass').autocomplete = signup ? 'new-password' : 'current-password'; }
$('lSwitch').addEventListener('click', () => { signup = !signup; $('lErr').textContent = ''; loginLabels(); });
$('loginForm').addEventListener('submit', e => {
  e.preventDefault(); const name = $('lName').value.trim(), pass = $('lPass').value;
  if (!check('lErr', [['lName', nameOk(name), t('اسم المستخدم من 3 لـ 20 حرف أو رقم، من غير مسافات.')], ['lPass', pass.length > 7, t('كلمة المرور 8 حروف على الأقل.')]])) return;
  busy($('lBtn'), 'lErr', async () => {
    await (signup ? api.signUp(name, pass) : api.signIn(name, pass));
    $('loginForm').reset(); signup = false; loginLabels(); if (after) { const a = after; after = ''; go(a); }
  });
});

/* ---------- البداية ---------- */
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

render();
}
