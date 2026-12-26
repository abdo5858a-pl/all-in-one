-- All in One: قاعدة بيانات السوق (Supabase / Postgres)
-- كل جدول عليه RLS، والعمليات الحساسة (طلب، رسوم نشر، حظر) بتتم من دوال بتتحقق من الصلاحية.

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 40),
  created_at timestamptz not null default now()
);
create table public.admins (user_id uuid primary key references auth.users on delete cascade);

create table public.settings (
  id int primary key default 1 check (id = 1),
  pay_to text not null default '' check (char_length(pay_to) <= 120),
  fee_rate numeric not null default 2 check (fee_rate between 0 and 50),   -- نسبة رسوم النشر العامة من سعر المنتج
  fee_rates jsonb not null default '{}' check (jsonb_typeof(fee_rates) = 'object'),  -- نسبة خاصة لقسم معيّن: {"vehicles": 0.5}
  ship_near int not null default 50 check (ship_near between 0 and 100000),
  ship_far int not null default 80 check (ship_far between 0 and 100000)
);
insert into public.settings default values;

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null default auth.uid() references public.profiles on delete cascade,
  name text not null check (char_length(btrim(name)) between 3 and 80),
  cat text not null check (cat ~ '^[a-z]{2,20}$'),
  price int not null check (price between 1 and 100000000),
  old int not null default 0 check (old = 0 or old > price),
  cond text not null check (cond in ('new', 'used')),
  stock int not null check (stock between 0 and 100000),
  city text not null check (char_length(city) <= 40),
  descr text not null check (char_length(descr) between 5 and 600),
  img text not null default 'package' check (img ~ '^[a-z_]{1,40}$'),
  photo text not null default '' check (photo = '' or photo ~ '^[0-9a-f-]{36}/[A-Za-z0-9-]+\.jpg$'),
  paused boolean not null default false,
  blocked boolean not null default false,
  paid_price int not null default 0,   -- أعلى سعر رسومه مدفوعة. المنتج بيظهر لو سعره مش أعلى منه
  created_at timestamptz not null default now()
);
create index on public.listings (seller_id);
create index on public.listings (created_at desc);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references public.profiles on delete cascade,
  seller_id uuid not null references public.profiles on delete cascade,
  name text not null check (char_length(btrim(name)) between 3 and 80),
  phone text not null check (phone ~ '^01[0125][0-9]{8}$'),
  gov text not null check (char_length(gov) between 2 and 40),
  address text not null check (char_length(btrim(address)) between 8 and 400),
  note text not null default '' check (char_length(note) <= 300),
  ship int not null, total bigint not null,
  status text not null default 'placed' check (status in ('placed', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  created_at timestamptz not null default now()
);
create index on public.orders (buyer_id);
create index on public.orders (seller_id);
create table public.order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders on delete cascade,
  listing_id uuid references public.listings on delete set null,
  name text not null, price int not null, qty int not null check (qty > 0),
  img text not null, photo text not null, cat text not null
);
create index on public.order_items (order_id);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.listings on delete set null,
  listing_name text not null,
  buyer_id uuid not null references public.profiles on delete cascade,
  seller_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  unique (listing_id, buyer_id)
);
create index on public.conversations (buyer_id);
create index on public.conversations (seller_id);
create table public.messages (
  id bigint generated always as identity primary key,
  conv_id uuid not null references public.conversations on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on public.messages (conv_id, created_at);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.profiles on delete cascade,
  listing_id uuid references public.listings on delete set null,
  listing_name text not null,
  price int not null,                  -- السعر اللي الدفعة بتغطيه
  amount int not null check (amount > 0),
  ref text not null check (char_length(btrim(ref)) between 4 and 60),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);
create unique index payments_one_pending on public.payments (listing_id) where status = 'pending';
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings on delete cascade,
  reporter_id uuid not null default auth.uid() references public.profiles on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 300),
  open boolean not null default true,
  created_at timestamptz not null default now(),
  unique (listing_id, reporter_id)
);

-- ---------- دوال ----------
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.admins where user_id = (select auth.uid())) $$;

create function public.rate_for(cat text) returns numeric language sql stable security definer set search_path = '' as
$$ select least(50, greatest(0, coalesce((fee_rates ->> rate_for.cat)::numeric, fee_rate))) from public.settings $$;
-- الرسوم على الجزء من السعر اللي لسه ما اتدفعش عنه
create function public.fee_due(cat text, price int, paid_price int) returns int language sql stable security definer set search_path = '' as $$
  select case when fee_due.price <= fee_due.paid_price or public.rate_for(fee_due.cat) = 0 then 0
    else greatest(1, round((fee_due.price - fee_due.paid_price) * public.rate_for(fee_due.cat) / 100))::int end $$;
create function public.on_listing_write() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then new.paid_price := 0;
  elsif old.paid_price > 0 and (new.cat <> old.cat or new.name <> old.name) then raise exception 'locked'; end if;
  if public.rate_for(new.cat) = 0 then new.paid_price := greatest(new.paid_price, new.price); end if;
  return new;
end $$;
create trigger listing_write before insert or update of name, cat, price on public.listings for each row execute function public.on_listing_write();
create function public.on_rates_change() returns trigger language plpgsql security definer set search_path = '' as
$$ begin update public.listings set paid_price = price where paid_price < price and public.rate_for(cat) = 0; return null; end $$;
create trigger rates_change after update of fee_rate, fee_rates on public.settings for each row execute function public.on_rates_change();

-- بيعمل بروفايل عند أول دخول للسوق. من غير trigger على auth.users، عشان المشروع ممكن يكون عليه تطبيق تاني ومستخدمينه ما يظهروش هنا
create function public.ensure_profile() returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); n text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select name into n from public.profiles where id = me;
  if n is not null then return n; end if;
  select left(btrim(coalesce(raw_user_meta_data ->> 'name', '')), 40) into n from auth.users where id = me;
  insert into public.profiles (id, name) values (me, case when char_length(btrim(n)) >= 2 then btrim(n) else 'مستخدم' end) on conflict (id) do nothing;
  return (select name from public.profiles where id = me);
end $$;

-- بيقسم السلة لطلب لكل بايع، والسعر والمخزون من القاعدة مش من المتصفح
create function public.place_order(items jsonb, name text, phone text, gov text, address text, note text) returns setof uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); s record; l record; cfg public.settings; oid uuid; fee int; n int; found_n int;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) not between 1 and 50 then raise exception 'bad_items'; end if;
  create temp table if not exists pg_temp.cart_lines (id uuid primary key, qty int not null) on commit drop;
  delete from pg_temp.cart_lines;
  insert into pg_temp.cart_lines select (x ->> 'id')::uuid, sum((x ->> 'qty')::int) from jsonb_array_elements(items) x group by 1;
  if exists (select 1 from pg_temp.cart_lines where qty < 1) then raise exception 'bad_items'; end if;
  select count(*) into n from pg_temp.cart_lines;
  perform 1 from public.listings p where p.id in (select c.id from pg_temp.cart_lines c) order by p.id for update;
  select count(*) into found_n from public.listings p join pg_temp.cart_lines c on c.id = p.id
    where not p.paused and not p.blocked and p.price <= p.paid_price and p.stock >= c.qty and p.seller_id <> me;
  if found_n <> n then raise exception 'unavailable'; end if;
  select * into cfg from public.settings;
  fee := case when place_order.gov in ('القاهرة', 'الجيزة', 'القليوبية') then cfg.ship_near else cfg.ship_far end;
  for s in select p.seller_id, sum(p.price::bigint * c.qty) as sub from public.listings p join pg_temp.cart_lines c on c.id = p.id group by 1 loop
    insert into public.orders (buyer_id, seller_id, name, phone, gov, address, note, ship, total)
      values (me, s.seller_id, place_order.name, place_order.phone, place_order.gov, place_order.address, coalesce(place_order.note, ''), fee, s.sub + fee)
      returning id into oid;
    insert into public.order_items (order_id, listing_id, name, price, qty, img, photo, cat)
      select oid, p.id, p.name, p.price, c.qty, p.img, p.photo, p.cat from public.listings p join pg_temp.cart_lines c on c.id = p.id where p.seller_id = s.seller_id;
    return next oid;
  end loop;
  update public.listings p set stock = p.stock - c.qty from pg_temp.cart_lines c where c.id = p.id;
end $$;

create function public.set_order_status(order_id uuid, new_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; me uuid := auth.uid();
begin
  select * into o from public.orders where id = set_order_status.order_id for update;
  if o.id is null or me is null or me not in (o.buyer_id, o.seller_id) then raise exception 'not_allowed'; end if;
  if not ((new_status = 'cancelled' and (o.status = 'placed' or (o.status = 'confirmed' and me = o.seller_id)))
    or (me = o.seller_id and (o.status, new_status) in (('placed', 'confirmed'), ('confirmed', 'shipped'), ('shipped', 'delivered')))
    or (me = o.buyer_id and o.status = 'shipped' and new_status = 'delivered')) then
    raise exception 'not_allowed'; end if;
  update public.orders set status = new_status where id = o.id;
  if new_status = 'cancelled' then
    update public.listings p set stock = least(100000, p.stock + i.qty) from public.order_items i where i.order_id = o.id and i.listing_id = p.id;
  end if;
end $$;

create function public.open_conversation(listing uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p public.listings; me uuid := auth.uid(); c uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select id into c from public.conversations where listing_id = listing and buyer_id = me;
  if c is not null then return c; end if;
  select * into p from public.listings where id = listing and not paused and not blocked and price <= paid_price;
  if p.id is null or p.seller_id = me then raise exception 'not_allowed'; end if;
  insert into public.conversations (listing_id, listing_name, buyer_id, seller_id) values (p.id, p.name, me, p.seller_id)
    on conflict (listing_id, buyer_id) do update set listing_name = excluded.listing_name returning id into c;
  return c;
end $$;

create function public.mark_read(conv uuid) returns void language sql security definer set search_path = '' as $$
  update public.messages m set read_at = now() from public.conversations c
  where c.id = conv and m.conv_id = c.id and m.read_at is null and m.sender_id <> auth.uid() and auth.uid() in (c.buyer_id, c.seller_id) $$;

create function public.submit_fee(listing uuid, ref text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.listings; due int;
begin
  select * into p from public.listings where id = listing and seller_id = auth.uid() and not blocked for update;
  if p.id is null then raise exception 'not_allowed'; end if;
  due := public.fee_due(p.cat, p.price, p.paid_price);
  if due = 0 then raise exception 'nothing_due'; end if;
  insert into public.payments (seller_id, listing_id, listing_name, price, amount, ref) values (p.seller_id, p.id, p.name, p.price, due, submit_fee.ref);
end $$;

create function public.decide_payment(payment uuid, approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.payments;
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  update public.payments set status = case when approve then 'approved' else 'rejected' end where id = payment and status = 'pending' returning * into r;
  if r.id is null then raise exception 'not_found'; end if;
  if approve then update public.listings set paid_price = greatest(paid_price, r.price) where id = r.listing_id; end if;
end $$;

create function public.block_listing(listing uuid, block boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  update public.listings set blocked = block where id = listing;
  update public.reports set open = false where listing_id = listing;
end $$;

-- أرقام إجمالية لصاحب التطبيق من غير عناوين أو تليفونات العملاء
create function public.admin_stats() returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  return json_build_object(
    'users', (select count(*) from public.profiles), 'listings', (select count(*) from public.listings where not blocked and not paused and price <= paid_price),
    'orders', (select count(*) from public.orders where status <> 'cancelled'), 'delivered', (select coalesce(sum(total - ship), 0) from public.orders where status = 'delivered'),
    'collected', (select coalesce(sum(amount), 0) from public.payments where status = 'approved'),
    'waiting', (select coalesce(sum(amount), 0) from public.payments where status = 'pending'));
end $$;

-- ---------- الصلاحيات ----------
alter table public.profiles enable row level security;      alter table public.admins enable row level security;
alter table public.settings enable row level security;
alter table public.listings enable row level security;      alter table public.orders enable row level security;
alter table public.order_items enable row level security;   alter table public.conversations enable row level security;
alter table public.messages enable row level security;      alter table public.payments enable row level security;
alter table public.reports enable row level security;

revoke all on public.profiles, public.admins, public.settings, public.listings, public.orders, public.order_items, public.conversations, public.messages, public.payments, public.reports from anon, authenticated;
grant select on public.profiles, public.settings, public.listings to anon, authenticated;
grant update (name) on public.profiles to authenticated;
grant update (pay_to, fee_rate, fee_rates, ship_near, ship_far) on public.settings to authenticated;
grant insert (name, cat, price, old, cond, stock, city, descr, img, photo, paused), update (name, cat, price, old, cond, stock, city, descr, img, photo, paused), delete on public.listings to authenticated;
grant select on public.orders, public.order_items, public.conversations, public.messages, public.payments, public.reports to authenticated;
grant insert (conv_id, body) on public.messages to authenticated;
grant insert (listing_id, reason) on public.reports to authenticated;

create policy read_all on public.profiles for select using (true);
create policy own_name on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy read_all on public.settings for select using (true);
create policy admin_edit on public.settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy read_visible on public.listings for select using ((not paused and not blocked and price <= paid_price) or seller_id = (select auth.uid()) or public.is_admin());
create policy add_own on public.listings for insert to authenticated with check (seller_id = (select auth.uid()));
create policy edit_own on public.listings for update to authenticated using (seller_id = (select auth.uid())) with check (seller_id = (select auth.uid()));
create policy delete_own on public.listings for delete to authenticated using (seller_id = (select auth.uid()));
create policy parties on public.orders for select to authenticated using ((select auth.uid()) in (buyer_id, seller_id));
create policy parties on public.order_items for select to authenticated using (exists (select 1 from public.orders o where o.id = order_id));
create policy parties on public.conversations for select to authenticated using ((select auth.uid()) in (buyer_id, seller_id));
create policy parties_read on public.messages for select to authenticated using (exists (select 1 from public.conversations c where c.id = conv_id));
create policy parties_send on public.messages for insert to authenticated with check (sender_id = (select auth.uid()) and exists (select 1 from public.conversations c where c.id = conv_id));
create policy own_or_admin on public.payments for select to authenticated using (seller_id = (select auth.uid()) or public.is_admin());
create policy admin_read on public.reports for select to authenticated using (public.is_admin());
create policy send_report on public.reports for insert to authenticated with check (reporter_id = (select auth.uid()));

-- دوال السوق بس، عشان ما نلمسش صلاحيات أي تطبيق تاني على نفس المشروع
revoke execute on function public.is_admin(), public.rate_for(text), public.fee_due(text, int, int), public.on_listing_write(), public.on_rates_change(), public.ensure_profile(), public.place_order(jsonb, text, text, text, text, text), public.set_order_status(uuid, text), public.open_conversation(uuid), public.mark_read(uuid), public.submit_fee(uuid, text), public.decide_payment(uuid, boolean), public.block_listing(uuid, boolean), public.admin_stats() from public, anon, authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.ensure_profile(), public.place_order(jsonb, text, text, text, text, text), public.set_order_status(uuid, text), public.open_conversation(uuid), public.mark_read(uuid), public.submit_fee(uuid, text), public.decide_payment(uuid, boolean), public.block_listing(uuid, boolean), public.admin_stats() to authenticated;

-- ---------- الصور والتحديث اللحظي ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('photos', 'photos', true, 1048576, array['image/jpeg']);
create policy photos_add on storage.objects for insert to authenticated with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy photos_delete on storage.objects for delete to authenticated using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy photos_own on storage.objects for select to authenticated using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
alter publication supabase_realtime add table public.messages, public.orders, public.conversations;
