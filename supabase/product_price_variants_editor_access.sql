-- Allow product price variant editing from the authenticated mobile app.

alter table public.product_price_variants enable row level security;

grant select, insert, update, delete
on table public.product_price_variants
to authenticated;

drop policy if exists "members read product price variants"
on public.product_price_variants;

drop policy if exists "owners create product price variants"
on public.product_price_variants;

drop policy if exists "owners update product price variants"
on public.product_price_variants;

drop policy if exists "owners delete product price variants"
on public.product_price_variants;

create policy "members read product price variants"
on public.product_price_variants
for select
using (public.is_shop_member(shop_id));

create policy "owners create product price variants"
on public.product_price_variants
for insert
with check (public.is_shop_owner(shop_id));

create policy "owners update product price variants"
on public.product_price_variants
for update
using (public.is_shop_owner(shop_id))
with check (public.is_shop_owner(shop_id));

create policy "owners delete product price variants"
on public.product_price_variants
for delete
using (public.is_shop_owner(shop_id));
