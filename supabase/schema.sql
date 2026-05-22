create extension if not exists vector;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.shop_members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  created_at timestamptz not null default now(),
  unique (shop_id, user_id)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  category text,
  brand text,
  selling_price numeric(12, 2) not null default 0,
  note text,
  main_image_url text,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_categories (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, name)
);

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  original_image_url text,
  cropped_image_url text,
  source text not null default 'manual' check (source in ('manual', 'confirmed_scan', 'admin_upload')),
  is_verified boolean not null default false,
  quality_score numeric(5, 4),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.product_embeddings (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  product_image_id uuid references public.product_images(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  embedding vector(768) not null,
  visual_signature text,
  model_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.scan_events (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid references public.profiles(id),
  original_image_url text,
  cropped_image_url text,
  bounding_box jsonb,
  visual_signature text,
  quality_score numeric(5, 4),
  selected_product_id uuid references public.products(id),
  confidence_score numeric(5, 4),
  result_status text not null check (result_status in ('matched', 'confirmed', 'created_new', 'rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.price_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  old_price numeric(12, 2),
  new_price numeric(12, 2) not null,
  changed_by uuid references public.profiles(id),
  changed_at timestamptz not null default now()
);

create table if not exists public.product_price_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  label text not null check (char_length(trim(label)) between 1 and 80),
  selling_price numeric(12, 2) not null check (selling_price >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, label)
);

create index if not exists product_embeddings_shop_idx on public.product_embeddings (shop_id);
create index if not exists products_shop_name_idx on public.products (shop_id, name);
create index if not exists product_categories_shop_order_idx on public.product_categories (shop_id, display_order, name);
create index if not exists product_price_variants_product_idx on public.product_price_variants (product_id, created_at);
create index if not exists product_embeddings_vector_idx
  on public.product_embeddings using hnsw (embedding vector_cosine_ops);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.is_shop_member(target_shop_id uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1
    from public.shop_members
    where shop_id = target_shop_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_shop_owner(target_shop_id uuid)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1
    from public.shop_members
    where shop_id = target_shop_id
      and user_id = auth.uid()
      and role = 'owner'
  );
$$;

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

create or replace function public.update_product_price(target_product_id uuid, new_selling_price numeric)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  target_product public.products%rowtype;
begin
  select * into target_product from public.products where id = target_product_id;
  if target_product.id is null then
    raise exception 'Product not found';
  end if;
  if not public.is_shop_owner(target_product.shop_id) then
    raise exception 'Only shop owners can update prices';
  end if;
  if new_selling_price < 0 then
    raise exception 'Price must not be negative';
  end if;

  update public.products
  set selling_price = new_selling_price, updated_at = now()
  where id = target_product_id;

  insert into public.price_history (product_id, shop_id, old_price, new_price, changed_by)
  values (target_product_id, target_product.shop_id, target_product.selling_price, new_selling_price, auth.uid());
end;
$$;

create or replace function public.match_product_embeddings(
  target_shop_id uuid,
  query_embedding vector(768),
  match_threshold float,
  match_count int
)
returns table (
  product_id uuid,
  name text,
  selling_price numeric,
  image_url text,
  similarity float
)
language sql
stable
security definer set search_path = public
as $$
  with ranked as (
    select
      p.id as product_id,
      p.name,
      p.selling_price,
      coalesce(p.main_image_url, pi.cropped_image_url, pi.original_image_url) as image_url,
      1 - (pe.embedding <=> query_embedding) as similarity,
      row_number() over (
        partition by p.id
        order by pe.embedding <=> query_embedding
      ) as product_rank
    from public.product_embeddings pe
    join public.products p on p.id = pe.product_id and p.is_active
    left join public.product_images pi on pi.id = pe.product_image_id
    where pe.shop_id = target_shop_id
      and (auth.role() = 'service_role' or public.is_shop_member(target_shop_id))
  )
  select ranked.product_id, ranked.name, ranked.selling_price, ranked.image_url, ranked.similarity
  from ranked
  where ranked.product_rank = 1
    and ranked.similarity >= match_threshold
  order by ranked.similarity desc
  limit greatest(match_count, 1);
$$;

create or replace function public.match_visual_product_embeddings(
  target_shop_id uuid,
  query_embedding vector(768),
  match_threshold float,
  match_count int,
  embedding_model_name text
)
returns table (
  product_id uuid,
  name text,
  selling_price numeric,
  image_url text,
  similarity float
)
language sql
stable
security definer set search_path = public
as $$
  with nearest as (
    select
      p.id as product_id,
      p.name,
      p.selling_price,
      coalesce(p.main_image_url, pi.cropped_image_url, pi.original_image_url) as image_url,
      1 - (pe.embedding <=> query_embedding) as similarity
    from public.product_embeddings pe
    join public.products p on p.id = pe.product_id
    left join public.product_images pi on pi.id = pe.product_image_id
    where pe.shop_id = target_shop_id
      and pe.model_name = embedding_model_name
      and (auth.role() = 'service_role' or public.is_shop_member(target_shop_id))
    order by pe.embedding <=> query_embedding
    limit greatest(match_count * 8, 32)
  ),
  ranked as (
    select
      nearest.*,
      row_number() over (
        partition by nearest.product_id
        order by nearest.similarity desc
      ) as product_rank
    from nearest
  )
  select ranked.product_id, ranked.name, ranked.selling_price, ranked.image_url, ranked.similarity
  from ranked
  where ranked.product_rank = 1
    and ranked.similarity >= match_threshold
  order by ranked.similarity desc
  limit greatest(match_count, 1);
$$;

alter table public.profiles enable row level security;
alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.products enable row level security;
alter table public.product_categories enable row level security;
alter table public.product_images enable row level security;
alter table public.product_embeddings enable row level security;
alter table public.scan_events enable row level security;
alter table public.price_history enable row level security;
alter table public.product_price_variants enable row level security;

create policy "profile self read" on public.profiles for select using (id = auth.uid());
create policy "profile self update" on public.profiles for update using (id = auth.uid());
create policy "shop members read shops" on public.shops for select using (public.is_shop_member(id));
create policy "members read membership" on public.shop_members for select using (public.is_shop_member(shop_id));
create policy "members read products" on public.products for select using (public.is_shop_member(shop_id));
create policy "owners create products" on public.products for insert with check (public.is_shop_owner(shop_id));
create policy "owners update products" on public.products for update using (public.is_shop_owner(shop_id));
create policy "owners delete products" on public.products for delete using (public.is_shop_owner(shop_id));
create policy "members read product categories" on public.product_categories for select using (public.is_shop_member(shop_id));
create policy "owners create product categories" on public.product_categories for insert with check (public.is_shop_owner(shop_id));
create policy "owners update product categories" on public.product_categories for update using (public.is_shop_owner(shop_id));
create policy "owners delete product categories" on public.product_categories for delete using (public.is_shop_owner(shop_id));
create policy "members read product images" on public.product_images for select using (public.is_shop_member(shop_id));
create policy "members read price history" on public.price_history for select using (public.is_shop_member(shop_id));
create policy "members read product price variants" on public.product_price_variants for select using (public.is_shop_member(shop_id));
create policy "owners create product price variants" on public.product_price_variants for insert with check (public.is_shop_owner(shop_id));
create policy "owners update product price variants" on public.product_price_variants for update using (public.is_shop_owner(shop_id));
create policy "owners delete product price variants" on public.product_price_variants for delete using (public.is_shop_owner(shop_id));
create policy "members read scan events" on public.scan_events for select using (public.is_shop_member(shop_id));

grant execute on function public.create_shop(text) to authenticated;
grant execute on function public.update_product_price(uuid, numeric) to authenticated;
revoke execute on function public.match_product_embeddings(uuid, vector, float, int) from anon;
revoke execute on function public.match_visual_product_embeddings(uuid, vector, float, int, text) from anon;
grant select, insert, update, delete on table public.product_categories to authenticated;
grant select, insert, update, delete on table public.product_price_variants to authenticated;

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

insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do update set public = excluded.public;

create policy "public product images" on storage.objects
for select using (bucket_id = 'product-images');
