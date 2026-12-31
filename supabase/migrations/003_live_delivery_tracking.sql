-- Live courier locations and customer-verified delivery handoff.
-- Apply after 001_quickkart.sql and 002_legacy_schema_alignment.sql.

create table if not exists public.delivery_locations (
  order_id uuid primary key references public.orders(id) on delete cascade,
  delivery_user_id uuid not null references public.profiles(id),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  updated_at timestamptz not null default now()
);

create index if not exists delivery_locations_updated_idx
  on public.delivery_locations (updated_at desc);

alter table public.delivery_locations enable row level security;
drop policy if exists delivery_locations_visible_to_order_parties on public.delivery_locations;
create policy delivery_locations_visible_to_order_parties
  on public.delivery_locations for select to authenticated using (
    public.quickkart_is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = delivery_locations.order_id
        and (
          o.user_id = (select auth.uid())
          or exists (
            select 1 from public.delivery_assignments d
            where d.order_id = o.id and d.delivery_user_id = (select auth.uid())
          )
        )
    )
  );

revoke all on public.delivery_locations from anon, authenticated;
grant select on public.delivery_locations to authenticated;

-- Handoff codes are hidden from direct table reads. Customers can fetch their
-- own code through a narrow RPC; delivery partners can only submit a guess.
create table if not exists public.delivery_handoff_codes (
  order_id uuid primary key references public.orders(id) on delete cascade,
  code text not null check (code ~ '^[0-9]{6}$'),
  failed_attempts smallint not null default 0 check (failed_attempts >= 0),
  created_at timestamptz not null default now()
);

alter table public.delivery_handoff_codes enable row level security;
revoke all on public.delivery_handoff_codes from anon, authenticated;

create or replace function public.quickkart_update_delivery_location(
  p_order_id uuid,
  p_latitude double precision,
  p_longitude double precision
)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.quickkart_is_delivery(auth.uid()) then
    raise exception 'Delivery account required' using errcode = '42501';
  end if;
  if p_latitude is null or p_longitude is null
     or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
    raise exception 'A valid location is required';
  end if;
  if not exists (
    select 1 from public.orders o
    join public.delivery_assignments d on d.order_id = o.id
    where o.id = p_order_id and d.delivery_user_id = auth.uid()
      and o.order_status = 'out_for_delivery'
  ) then
    raise exception 'This active delivery is not assigned to your account' using errcode = '42501';
  end if;

  insert into public.delivery_locations (order_id, delivery_user_id, latitude, longitude, updated_at)
  values (p_order_id, auth.uid(), p_latitude, p_longitude, now())
  on conflict (order_id) do update set
    delivery_user_id = excluded.delivery_user_id,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    updated_at = excluded.updated_at;
end;
$$;

create or replace function public.quickkart_customer_delivery_code(p_order_id uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not exists (
    select 1 from public.orders o
    where o.id = p_order_id and o.user_id = auth.uid() and o.order_status = 'out_for_delivery'
  ) then
    raise exception 'Delivery code is available only to the customer while the order is on the way' using errcode = '42501';
  end if;
  select code into v_code from public.delivery_handoff_codes where order_id = p_order_id;
  return v_code;
end;
$$;

create or replace function public.quickkart_admin_set_order_status(
  p_order_id uuid,
  p_status text,
  p_delivery_user_id uuid default null
)
returns public.orders
language plpgsql security definer set search_path = public as $$
declare v_order public.orders%rowtype;
begin
  if not public.quickkart_is_admin() then raise exception 'Administrator access required' using errcode = '42501'; end if;
  if p_status not in ('confirmed', 'processing', 'out_for_delivery', 'delivered') then raise exception 'Unsupported order status'; end if;
  select * into v_order from public.orders where orders.id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.order_status in ('delivered', 'cancelled') then raise exception 'This order is already closed'; end if;
  if p_status = 'confirmed' and not (v_order.order_status = 'pending' and v_order.payment_status = 'paid') then raise exception 'Only a paid online order can be confirmed from pending'; end if;
  if p_status = 'processing' and v_order.order_status <> 'confirmed' then raise exception 'Confirm the order before packing it'; end if;
  if p_status = 'out_for_delivery' then
    if v_order.order_status not in ('confirmed', 'processing') then raise exception 'Confirm and pack the order before dispatch'; end if;
    if p_delivery_user_id is null or not public.quickkart_is_delivery(p_delivery_user_id) then raise exception 'Assign one of the active delivery accounts first'; end if;
    insert into public.delivery_assignments (order_id, delivery_user_id, assigned_by)
    values (p_order_id, p_delivery_user_id, auth.uid())
    on conflict (order_id) do update set delivery_user_id = excluded.delivery_user_id, assigned_by = excluded.assigned_by;
    insert into public.delivery_handoff_codes (order_id, code, failed_attempts, created_at)
    values (p_order_id, lpad(floor(random() * 1000000)::integer::text, 6, '0'), 0, now())
    on conflict (order_id) do update set
      code = excluded.code,
      failed_attempts = 0,
      created_at = excluded.created_at;
  end if;
  if p_status = 'delivered' and v_order.order_status <> 'out_for_delivery' then raise exception 'Order must be out for delivery first'; end if;
  if p_status = 'delivered' then
    delete from public.delivery_handoff_codes where order_id = p_order_id;
    delete from public.delivery_locations where order_id = p_order_id;
  end if;
  update public.orders set order_status = p_status,
    payment_status = case when p_status = 'delivered' and payment_method = 'COD' then 'paid' else payment_status end
  where orders.id = p_order_id returning * into v_order;
  return v_order;
end;
$$;

drop function if exists public.quickkart_delivery_set_order_status(uuid, text);
create or replace function public.quickkart_delivery_set_order_status(
  p_order_id uuid,
  p_status text,
  p_delivery_code text
)
returns public.orders
language plpgsql security definer set search_path = public as $$
declare v_order public.orders%rowtype; v_code public.delivery_handoff_codes%rowtype;
begin
  if not public.quickkart_is_delivery(auth.uid()) then raise exception 'Delivery account required' using errcode = '42501'; end if;
  if p_status <> 'delivered' then raise exception 'Delivery staff can only mark an active delivery complete'; end if;
  if p_delivery_code is null or p_delivery_code !~ '^[0-9]{6}$' then return null; end if;
  select o.* into v_order from public.orders o join public.delivery_assignments d on d.order_id = o.id
    where o.id = p_order_id and d.delivery_user_id = auth.uid() for update of o;
  if not found then raise exception 'Assigned order not found'; end if;
  if v_order.order_status = 'delivered' then return v_order; end if;
  if v_order.order_status <> 'out_for_delivery' then raise exception 'Order is not out for delivery'; end if;

  select * into v_code from public.delivery_handoff_codes where order_id = p_order_id for update;
  if not found or v_code.failed_attempts >= 5 then return null; end if;
  if v_code.code <> p_delivery_code then
    update public.delivery_handoff_codes set failed_attempts = failed_attempts + 1 where order_id = p_order_id;
    return null;
  end if;

  update public.orders set order_status = 'delivered',
    payment_status = case when payment_method = 'COD' then 'paid' else payment_status end
  where orders.id = p_order_id returning * into v_order;
  delete from public.delivery_handoff_codes where order_id = p_order_id;
  delete from public.delivery_locations where order_id = p_order_id;
  return v_order;
end;
$$;

revoke all on function public.quickkart_update_delivery_location(uuid, double precision, double precision) from public, anon;
grant execute on function public.quickkart_update_delivery_location(uuid, double precision, double precision) to authenticated;
revoke all on function public.quickkart_customer_delivery_code(uuid) from public, anon;
grant execute on function public.quickkart_customer_delivery_code(uuid) to authenticated;
revoke all on function public.quickkart_admin_set_order_status(uuid, text, uuid) from public, anon;
grant execute on function public.quickkart_admin_set_order_status(uuid, text, uuid) to authenticated;
revoke all on function public.quickkart_delivery_set_order_status(uuid, text, text) from public, anon;
grant execute on function public.quickkart_delivery_set_order_status(uuid, text, text) to authenticated;

do $$ begin
  alter publication supabase_realtime add table public.delivery_locations;
exception when duplicate_object then null; when undefined_object then null;
end $$;

notify pgrst, 'reload schema';
