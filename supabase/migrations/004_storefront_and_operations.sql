-- Storefront discovery, reviews, delivery windows, stock audit and notifications.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
alter table public.products add column if not exists variant_group text;
alter table public.products add column if not exists brand text;
create index if not exists products_variant_group_idx on public.products (variant_group) where variant_group is not null;

create table if not exists public.product_categories (
  name text primary key check (length(trim(name)) between 2 and 80),
  emoji text not null default '🛒',
  sort_order integer not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.product_categories (name, emoji, sort_order)
select distinct p.category,
  case p.category
    when 'Fruits & vegetables' then '🥑'
    when 'Dairy & breakfast' then '🥛'
    when 'Snacks & treats' then '🍪'
    when 'Drinks' then '🥤'
    when 'Pantry staples' then '🫙'
    when 'Home care' then '🧽'
    else '🛒'
  end,
  row_number() over (order by p.category) * 10
from public.products p
on conflict (name) do nothing;

create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id bigint not null references public.products(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  review text not null default '' check (length(review) <= 1000),
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, user_id)
);
create index if not exists product_reviews_product_idx on public.product_reviews (product_id, created_at desc) where is_published;
drop trigger if exists product_reviews_touch_updated_at on public.product_reviews;
create trigger product_reviews_touch_updated_at before update on public.product_reviews
for each row execute function public.quickkart_touch_updated_at();

create table if not exists public.inventory_events (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products(id) on delete cascade,
  previous_quantity integer not null,
  new_quantity integer not null,
  adjustment integer not null,
  reason text not null,
  actor_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists inventory_events_product_idx on public.inventory_events (product_id, created_at desc);

create or replace function public.quickkart_audit_product_stock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.stock_quantity is distinct from new.stock_quantity then
    insert into public.inventory_events (product_id, previous_quantity, new_quantity, adjustment, reason, actor_user_id)
    values (new.id, old.stock_quantity, new.stock_quantity, new.stock_quantity - old.stock_quantity,
      case when public.quickkart_is_admin() then 'Admin stock adjustment' else 'Order reservation or release' end,
      auth.uid());
  end if;
  return new;
end;
$$;
drop trigger if exists products_audit_stock on public.products;
create trigger products_audit_stock after update of stock_quantity on public.products
for each row execute function public.quickkart_audit_product_stock();

create table if not exists public.quickkart_delivery_windows (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(trim(label)) between 3 and 100),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  capacity integer not null default 20 check (capacity between 1 and 500),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists quickkart_delivery_windows_time_idx on public.quickkart_delivery_windows (starts_at) where is_active;
alter table public.orders add column if not exists delivery_window_id uuid references public.quickkart_delivery_windows(id) on delete set null;
alter table public.orders add column if not exists delivery_window_label text not null default 'Express · 30–45 minutes';

create or replace function public.quickkart_available_delivery_windows()
returns table (id uuid, label text, starts_at timestamptz, ends_at timestamptz, capacity integer, spots_remaining integer)
language sql stable security definer set search_path = public as $$
  select w.id, w.label, w.starts_at, w.ends_at, w.capacity,
    greatest(0, w.capacity - count(o.id)::integer) as spots_remaining
  from public.quickkart_delivery_windows w
  left join public.orders o on o.delivery_window_id = w.id and o.order_status <> 'cancelled'
  where w.is_active and w.starts_at > now()
  group by w.id
  having count(o.id) < w.capacity
  order by w.starts_at
  limit 24;
$$;

create or replace function public.quickkart_set_order_delivery_window(p_order_id uuid, p_window_id uuid default null)
returns table (delivery_window_id uuid, delivery_window_label text, estimated_delivery_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders%rowtype;
  v_window public.quickkart_delivery_windows%rowtype;
  v_settings public.store_settings%rowtype;
  v_booked integer;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select * into v_order from public.orders where id = p_order_id and user_id = auth.uid() for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.order_status not in ('pending', 'confirmed') then raise exception 'This order can no longer change its delivery slot'; end if;
  if p_window_id is null then
    select * into v_settings from public.store_settings where singleton = true;
    update public.orders set delivery_window_id = null, delivery_window_label = 'Express · ' || v_settings.estimate_min_minutes || '–' || v_settings.estimate_max_minutes || ' minutes',
      estimated_delivery_min = v_settings.estimate_min_minutes, estimated_delivery_max = v_settings.estimate_max_minutes,
      estimated_delivery_at = now() + make_interval(mins => v_settings.estimate_max_minutes)
      where id = p_order_id;
    return query select null::uuid, 'Express · ' || v_settings.estimate_min_minutes || '–' || v_settings.estimate_max_minutes || ' minutes', now() + make_interval(mins => v_settings.estimate_max_minutes);
    return;
  end if;
  select * into v_window from public.quickkart_delivery_windows where id = p_window_id and is_active for update;
  if not found or v_window.starts_at <= now() then raise exception 'That delivery slot is no longer available'; end if;
  select count(*) into v_booked from public.orders where delivery_window_id = p_window_id and order_status <> 'cancelled' and id <> p_order_id;
  if v_booked >= v_window.capacity then raise exception 'That delivery slot just filled up. Choose another time.'; end if;
  update public.orders set delivery_window_id = v_window.id, delivery_window_label = v_window.label,
    estimated_delivery_min = greatest(1, ceil(extract(epoch from (v_window.starts_at - now())) / 60)::integer),
    estimated_delivery_max = greatest(1, ceil(extract(epoch from (v_window.ends_at - now())) / 60)::integer),
    estimated_delivery_at = v_window.ends_at where id = p_order_id;
  return query select v_window.id, v_window.label, v_window.ends_at;
end;
$$;

create table if not exists public.store_banners (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 2 and 100),
  subtitle text not null default '' check (length(subtitle) <= 180),
  cta_label text not null default 'Shop now' check (length(cta_label) <= 40),
  category text,
  emoji text not null default '🛍️',
  theme text not null default 'mint' check (theme in ('mint', 'peach', 'sky', 'cream')),
  starts_at timestamptz,
  ends_at timestamptz,
  sort_order integer not null default 100,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

create table if not exists public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid references public.orders(id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists user_notifications_inbox_idx on public.user_notifications (user_id, created_at desc);

create or replace function public.quickkart_notify_order_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_title text; v_body text;
begin
  if old.order_status is not distinct from new.order_status then return new; end if;
  v_title := case new.order_status
    when 'confirmed' then 'Your order is confirmed'
    when 'processing' then 'Your basket is being packed'
    when 'out_for_delivery' then 'Your courier is on the way'
    when 'delivered' then 'Your order was delivered'
    when 'cancelled' then 'Your order was cancelled'
    else 'Your order was updated' end;
  v_body := 'Order ' || new.order_number || ' · ' || replace(new.order_status, '_', ' ');
  insert into public.user_notifications (user_id, order_id, title, body) values (new.user_id, new.id, v_title, v_body);
  return new;
end;
$$;
drop trigger if exists orders_notify_customer on public.orders;
create trigger orders_notify_customer after update of order_status on public.orders
for each row execute function public.quickkart_notify_order_status();

alter table public.product_categories enable row level security;
alter table public.product_reviews enable row level security;
alter table public.inventory_events enable row level security;
alter table public.quickkart_delivery_windows enable row level security;
alter table public.store_banners enable row level security;
alter table public.user_notifications enable row level security;
drop policy if exists quickkart_product_images_public_read on storage.objects;
create policy quickkart_product_images_public_read on storage.objects for select to anon, authenticated using (bucket_id = 'product-images');
drop policy if exists quickkart_product_images_admin_write on storage.objects;
create policy quickkart_product_images_admin_write on storage.objects for all to authenticated using (bucket_id = 'product-images' and public.quickkart_is_admin()) with check (bucket_id = 'product-images' and public.quickkart_is_admin());

drop policy if exists product_categories_public_read on public.product_categories;
create policy product_categories_public_read on public.product_categories for select to anon, authenticated using (is_active or public.quickkart_is_admin());
drop policy if exists product_categories_admin_write on public.product_categories;
create policy product_categories_admin_write on public.product_categories for all to authenticated using (public.quickkart_is_admin()) with check (public.quickkart_is_admin());
drop policy if exists product_reviews_public_read on public.product_reviews;
create policy product_reviews_public_read on public.product_reviews for select to anon, authenticated using (is_published);
drop policy if exists product_reviews_customer_insert on public.product_reviews;
create policy product_reviews_customer_insert on public.product_reviews for insert to authenticated with check (
  user_id = (select auth.uid()) and exists (
    select 1 from public.order_items oi join public.orders o on o.id = oi.order_id
    where oi.product_id = product_reviews.product_id and o.user_id = (select auth.uid()) and o.order_status = 'delivered'
  )
);
drop policy if exists product_reviews_customer_update on public.product_reviews;
create policy product_reviews_customer_update on public.product_reviews for update to authenticated using (user_id = (select auth.uid()) or public.quickkart_is_admin()) with check (user_id = (select auth.uid()) or public.quickkart_is_admin());
drop policy if exists product_reviews_customer_delete on public.product_reviews;
create policy product_reviews_customer_delete on public.product_reviews for delete to authenticated using (user_id = (select auth.uid()) or public.quickkart_is_admin());
drop policy if exists inventory_events_admin_read on public.inventory_events;
create policy inventory_events_admin_read on public.inventory_events for select to authenticated using (public.quickkart_is_admin());
drop policy if exists delivery_windows_public_read on public.quickkart_delivery_windows;
create policy delivery_windows_public_read on public.quickkart_delivery_windows for select to anon, authenticated using (is_active and starts_at > now() or public.quickkart_is_admin());
drop policy if exists delivery_windows_admin_write on public.quickkart_delivery_windows;
create policy delivery_windows_admin_write on public.quickkart_delivery_windows for all to authenticated using (public.quickkart_is_admin()) with check (public.quickkart_is_admin());
drop policy if exists store_banners_public_read on public.store_banners;
create policy store_banners_public_read on public.store_banners for select to anon, authenticated using (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()) or public.quickkart_is_admin());
drop policy if exists store_banners_admin_write on public.store_banners;
create policy store_banners_admin_write on public.store_banners for all to authenticated using (public.quickkart_is_admin()) with check (public.quickkart_is_admin());
drop policy if exists user_notifications_owner_read on public.user_notifications;
create policy user_notifications_owner_read on public.user_notifications for select to authenticated using (user_id = (select auth.uid()) or public.quickkart_is_admin());
drop policy if exists user_notifications_owner_update on public.user_notifications;
create policy user_notifications_owner_update on public.user_notifications for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.product_categories, public.product_reviews, public.quickkart_delivery_windows, public.store_banners to anon, authenticated;
grant insert, update, delete on public.product_categories, public.store_banners, public.quickkart_delivery_windows to authenticated;
grant insert, update, delete on public.product_reviews to authenticated;
grant select on public.inventory_events to authenticated;
grant select, update on public.user_notifications to authenticated;
grant usage, select on sequence public.inventory_events_id_seq to authenticated;
revoke all on function public.quickkart_available_delivery_windows() from public, anon;
grant execute on function public.quickkart_available_delivery_windows() to authenticated;
revoke all on function public.quickkart_set_order_delivery_window(uuid,uuid) from public, anon;
grant execute on function public.quickkart_set_order_delivery_window(uuid,uuid) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.user_notifications;
exception when duplicate_object then null;
end $$;

notify pgrst, 'reload schema';
