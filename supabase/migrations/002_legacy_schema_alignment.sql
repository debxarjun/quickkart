-- Bring older QuickKart installations up to the current catalog and checkout shape.
-- Existing products and orders stay in place; new fields are backfilled with safe defaults.
alter table public.products
  add column if not exists description text not null default '',
  add column if not exists mrp numeric(10,2),
  add column if not exists image_url text,
  add column if not exists low_stock_threshold integer not null default 5;

update public.products set mrp = price where mrp is null;
alter table public.products alter column mrp set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.products'::regclass and conname = 'products_mrp_gte_price'
  ) then
    alter table public.products
      add constraint products_mrp_gte_price check (mrp >= price) not valid;
  end if;
end;
$$;

alter table public.addresses
  add column if not exists updated_at timestamptz not null default now();

alter table public.orders
  add column if not exists estimated_delivery_min integer not null default 30,
  add column if not exists estimated_delivery_max integer not null default 45,
  add column if not exists estimated_delivery_at timestamptz not null default (now() + interval '45 minutes'),
  add column if not exists expires_at timestamptz,
  add column if not exists cancelled_reason text;

-- Older installs used an integer item reference while products use a bigint identity.
alter table public.order_items
  alter column product_id type bigint using product_id::bigint;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.order_items'::regclass and conname = 'order_items_product_id_fkey'
  ) then
    alter table public.order_items
      add constraint order_items_product_id_fkey
      foreign key (product_id) references public.products(id) on delete set null not valid;
  end if;
end;
$$;

create index if not exists products_active_category_idx on public.products (category, name) where is_active;
create index if not exists products_low_stock_idx on public.products (stock_quantity) where is_active;

create or replace function public.quickkart_create_order(
  p_address_id uuid,
  p_items jsonb,
  p_payment_method text
)
returns table (
  id uuid,
  order_number text,
  subtotal numeric,
  delivery_fee numeric,
  total_amount numeric,
  payment_method text,
  estimated_delivery_min integer,
  estimated_delivery_max integer
)
language plpgsql security definer set search_path = public as $$
declare
  v_user_id uuid := auth.uid();
  v_address public.addresses%rowtype;
  v_profile public.profiles%rowtype;
  v_settings public.store_settings%rowtype;
  v_product public.products%rowtype;
  v_item jsonb;
  v_product_id bigint;
  v_quantity integer;
  v_subtotal numeric(10,2) := 0;
  v_delivery_fee numeric(10,2) := 0;
  v_total numeric(10,2);
  v_order_id uuid;
  v_order_number text;
  v_min integer;
  v_max integer;
  v_expires_at timestamptz;
  v_payment_method text := upper(trim(p_payment_method));
  v_item_count integer;
begin
  if v_user_id is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if v_payment_method not in ('COD', 'UPI') then raise exception 'Unsupported payment method'; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Cart must be a list of products'; end if;
  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 80 then raise exception 'Cart item count is invalid'; end if;
  if (select count(distinct value ->> 'product_id') from jsonb_array_elements(p_items)) <> v_item_count then
    raise exception 'Cart contains duplicate products';
  end if;
  perform public.quickkart_expire_unpaid_orders();

  select * into v_address from public.addresses where addresses.id = p_address_id and addresses.user_id = v_user_id for share;
  if not found then raise exception 'Select a saved delivery address'; end if;
  select * into v_profile from public.profiles where profiles.id = v_user_id;
  select * into v_settings from public.store_settings where singleton = true;
  v_min := v_settings.estimate_min_minutes;
  v_max := v_settings.estimate_max_minutes;
  v_expires_at := case when v_payment_method = 'UPI' then now() + interval '20 minutes' else null end;

  for v_item in
    select value from jsonb_array_elements(p_items) order by (value ->> 'product_id')::bigint
  loop
    begin
      v_product_id := (v_item ->> 'product_id')::bigint;
      v_quantity := (v_item ->> 'quantity')::integer;
    exception when others then
      raise exception 'Cart contains an invalid product or quantity';
    end;
    if v_product_id < 1 then raise exception 'Cart contains an invalid product or quantity'; end if;
    if v_quantity < 1 or v_quantity > 50 then raise exception 'Product quantity is invalid'; end if;
    select * into v_product from public.products where products.id = v_product_id and is_active for update;
    if not found then raise exception 'A product is no longer available'; end if;
    if v_product.stock_quantity < v_quantity then raise exception 'Not enough stock for %', v_product.name; end if;
    v_subtotal := v_subtotal + (v_product.price * v_quantity);
  end loop;

  v_delivery_fee := case when v_subtotal >= v_settings.free_delivery_threshold then 0 else v_settings.delivery_fee end;
  v_total := v_subtotal + v_delivery_fee;
  v_order_number := 'QK-' || to_char(now() at time zone 'UTC', 'YYYYMMDD') || '-' || lpad(nextval('public.quickkart_order_number_seq')::text, 6, '0');

  insert into public.orders (
    user_id, order_number, address_id, delivery_name, delivery_phone, address_label,
    address_line, landmark, city, state, pincode, latitude, longitude,
    subtotal, delivery_fee, total_amount, payment_method, payment_status,
    payment_provider, order_status, estimated_delivery_min, estimated_delivery_max,
    estimated_delivery_at, expires_at
  ) values (
    v_user_id, v_order_number, v_address.id, v_profile.full_name, v_profile.phone, v_address.label,
    v_address.address_line, v_address.landmark, v_address.city, v_address.state, v_address.pincode,
    v_address.latitude, v_address.longitude, v_subtotal, v_delivery_fee, v_total,
    v_payment_method, 'pending', case when v_payment_method = 'UPI' then 'razorpay' else 'COD' end,
    case when v_payment_method = 'COD' then 'confirmed' else 'pending' end,
    v_min, v_max, now() + make_interval(mins => v_max), v_expires_at
  ) returning orders.id, orders.order_number into v_order_id, v_order_number;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_product_id := (v_item ->> 'product_id')::bigint;
    v_quantity := (v_item ->> 'quantity')::integer;
    select * into v_product from public.products where products.id = v_product_id;
    insert into public.order_items (order_id, product_id, product_name, product_category, price, quantity, unit, line_total)
    values (v_order_id, v_product.id, v_product.name, v_product.category, v_product.price, v_quantity, v_product.unit, v_product.price * v_quantity);
    update public.products set stock_quantity = stock_quantity - v_quantity where products.id = v_product_id;
  end loop;

  return query select v_order_id, v_order_number, v_subtotal, v_delivery_fee, v_total, v_payment_method, v_min, v_max;
end;
$$;

notify pgrst, 'reload schema';
