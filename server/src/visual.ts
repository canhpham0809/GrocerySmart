import { pipeline, RawImage, type Tensor } from '@huggingface/transformers';
import { admin } from './supabase.js';

export const VISUAL_MODEL_NAME = 'Xenova/clip-vit-base-patch32';
const databaseDimensions = 768;

type VisualEmbeddingRow = {
  embedding: number[] | string;
  product_id: string;
  product_image_id: string | null;
  product_images:
    | {
        cropped_image_url: string | null;
        original_image_url: string | null;
      }
    | Array<{
        cropped_image_url: string | null;
        original_image_url: string | null;
      }>
    | null;
  products:
    | {
        id: string;
        main_image_url: string | null;
        name: string;
        selling_price: number;
      }
    | Array<{
        id: string;
        main_image_url: string | null;
        name: string;
        selling_price: number;
      }>
    | null;
};

type PriceVariantRow = {
  id: string;
  label: string;
  product_id: string;
  selling_price: number | string;
};

type VisualMatch = {
  imageUrl: string | null;
  name: string;
  price: number;
  productId: string;
  similarity: number;
};

type VisualMatchRpcRow = {
  image_url: string | null;
  name: string;
  product_id: string;
  selling_price: number | string;
  similarity: number | string;
};

let visualExtractor: Promise<unknown> | undefined;
let visualRpcAvailable = true;

function normalize(values: number[]) {
  const magnitude = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0)) || 1;
  return values.map((value) => value / magnitude);
}

function asDatabaseVector(values: number[]) {
  return [...normalize(values), ...new Array(Math.max(0, databaseDimensions - values.length)).fill(0)];
}

function parseVector(value: number[] | string) {
  if (Array.isArray(value)) {
    return value;
  }

  return value
    .replace(/^\[/, '')
    .replace(/\]$/, '')
    .split(',')
    .filter(Boolean)
    .map(Number);
}

function cosine(left: number[], right: number[]) {
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  const length = Math.min(left.length, right.length);

  for (let index = 0; index < length; index += 1) {
    dot += left[index] * right[index];
    leftNorm += left[index] * left[index];
    rightNorm += right[index] * right[index];
  }

  return dot / ((Math.sqrt(leftNorm) || 1) * (Math.sqrt(rightNorm) || 1));
}

async function getVisualExtractor() {
  if (!visualExtractor) {
    visualExtractor = pipeline('image-feature-extraction', VISUAL_MODEL_NAME);
  }

  return visualExtractor as Promise<
    (image: RawImage) => Promise<Tensor>
  >;
}

export async function warmVisualEmbeddingModel() {
  await getVisualExtractor();
}

export async function embedVisualImage(image: Buffer) {
  const extractor = await getVisualExtractor();
  const rawImage = await RawImage.fromBlob(new Blob([new Uint8Array(image)], { type: 'image/jpeg' }));
  const features = await extractor(rawImage);

  return asDatabaseVector(Array.from(features.data as Float32Array));
}

async function addPriceVariants(matches: VisualMatch[]) {
  if (!matches.length) {
    return [];
  }

  const { data: variantRows, error: variantError } = await admin
    .from('product_price_variants')
    .select('id, product_id, label, selling_price')
    .in('product_id', matches.map((match) => match.productId))
    .order('created_at', { ascending: true });

  if (variantError) {
    console.warn('Could not read product price variants.', variantError.message);
    return matches.map((match) => ({ ...match, priceVariants: [] }));
  }

  const variantsByProduct = new Map<string, Array<{
    id: string;
    label: string;
    sellingPrice: number;
  }>>();
  for (const variant of (variantRows ?? []) as PriceVariantRow[]) {
    const variants = variantsByProduct.get(variant.product_id) ?? [];
    variants.push({
      id: variant.id,
      label: variant.label,
      sellingPrice: Number(variant.selling_price),
    });
    variantsByProduct.set(variant.product_id, variants);
  }

  return matches.map((match) => ({
    ...match,
    priceVariants: variantsByProduct.get(match.productId) ?? [],
  }));
}

async function findVisualMatchesWithRpc(shopId: string, query: number[], matchCount: number, threshold: number) {
  if (!visualRpcAvailable) {
    return undefined;
  }

  const { data, error } = await admin.rpc('match_visual_product_embeddings', {
    embedding_model_name: VISUAL_MODEL_NAME,
    match_count: matchCount,
    match_threshold: threshold,
    query_embedding: query,
    target_shop_id: shopId,
  });

  if (error) {
    visualRpcAvailable = false;
    console.warn('Visual vector RPC unavailable; using in-process lookup.', error.message);
    return undefined;
  }

  return ((data ?? []) as VisualMatchRpcRow[]).map((match) => ({
    imageUrl: match.image_url,
    name: match.name,
    price: Number(match.selling_price),
    productId: match.product_id,
    similarity: Number(match.similarity),
  }));
}

async function findVisualMatchesInProcess(shopId: string, query: number[], matchCount: number, threshold: number) {
  const { data, error } = await admin
    .from('product_embeddings')
    .select(
      'product_id, product_image_id, embedding, products!inner(id, name, selling_price, main_image_url), product_images(cropped_image_url, original_image_url)',
    )
    .eq('shop_id', shopId)
    .eq('model_name', VISUAL_MODEL_NAME)
    .limit(1200);

  if (error) {
    throw error;
  }

  const bestByProduct = new Map<
    string,
    VisualMatch
  >();

  for (const row of (data ?? []) as unknown as VisualEmbeddingRow[]) {
    const product = Array.isArray(row.products) ? row.products[0] : row.products;
    const image = Array.isArray(row.product_images) ? row.product_images[0] : row.product_images;
    if (!product) {
      continue;
    }

    const similarity = cosine(query, parseVector(row.embedding));
    if (similarity < threshold) {
      continue;
    }

    const current = bestByProduct.get(product.id);
    if (!current || similarity > current.similarity) {
      bestByProduct.set(product.id, {
        imageUrl: product.main_image_url ?? image?.cropped_image_url ?? image?.original_image_url ?? null,
        name: product.name,
        price: Number(product.selling_price),
        productId: product.id,
        similarity,
      });
    }
  }

  const matches = [...bestByProduct.values()]
    .sort((left, right) => right.similarity - left.similarity)
    .slice(0, matchCount);

  return matches;
}

export async function findVisualMatches(shopId: string, query: number[], matchCount: number, threshold: number) {
  const rpcMatches = await findVisualMatchesWithRpc(shopId, query, matchCount, threshold);
  return addPriceVariants(rpcMatches ?? await findVisualMatchesInProcess(shopId, query, matchCount, threshold));
}
