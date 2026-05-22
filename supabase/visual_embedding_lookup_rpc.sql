-- Use Supabase vector lookup for CLIP scan matches instead of pulling embeddings into the API.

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

revoke execute on function public.match_visual_product_embeddings(uuid, vector, float, int, text) from anon;
