-- Product category master data for existing GrocerySmart databases.

create table if not exists public.product_categories (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, name)
);

create index if not exists product_categories_shop_order_idx
  on public.product_categories (shop_id, display_order, name);

alter table public.product_categories enable row level security;

grant select, insert, update, delete
on table public.product_categories
to authenticated;

drop policy if exists "members read product categories"
on public.product_categories;

drop policy if exists "owners create product categories"
on public.product_categories;

drop policy if exists "owners update product categories"
on public.product_categories;

drop policy if exists "owners delete product categories"
on public.product_categories;

create policy "members read product categories"
on public.product_categories
for select
using (public.is_shop_member(shop_id));

create policy "owners create product categories"
on public.product_categories
for insert
with check (public.is_shop_owner(shop_id));

create policy "owners update product categories"
on public.product_categories
for update
using (public.is_shop_owner(shop_id));

create policy "owners delete product categories"
on public.product_categories
for delete
using (public.is_shop_owner(shop_id));

create or replace function public.create_shop(shop_name text)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  next_shop_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if nullif(trim(shop_name), '') is null then
    raise exception 'Shop name is required';
  end if;

  insert into public.profiles (id) values (auth.uid()) on conflict (id) do nothing;
  insert into public.shops (name, owner_id)
  values (trim(shop_name), auth.uid())
  returning id into next_shop_id;
  insert into public.shop_members (shop_id, user_id, role)
  values (next_shop_id, auth.uid(), 'owner');
  insert into public.product_categories (shop_id, name, display_order)
  values
    (next_shop_id, 'Đồ uống', 10),
    (next_shop_id, 'Bánh kẹo', 20),
    (next_shop_id, 'Mì, cháo, phở', 30),
    (next_shop_id, 'Gia vị', 40),
    (next_shop_id, 'Sữa và dinh dưỡng', 50),
    (next_shop_id, 'Đồ dùng gia đình', 60),
    (next_shop_id, 'Chăm sóc cá nhân', 70),
    (next_shop_id, 'Khác', 80);
  return next_shop_id;
end;
$$;

grant execute on function public.create_shop(text) to authenticated;

insert into public.product_categories (shop_id, name, display_order)
select
  shops.id,
  defaults.name,
  defaults.display_order
from public.shops
cross join (
  values
    ('Đồ uống', 10),
    ('Bánh kẹo', 20),
    ('Mì, cháo, phở', 30),
    ('Gia vị', 40),
    ('Sữa và dinh dưỡng', 50),
    ('Đồ dùng gia đình', 60),
    ('Chăm sóc cá nhân', 70),
    ('Khác', 80)
) as defaults(name, display_order)
on conflict (shop_id, name) do nothing;
