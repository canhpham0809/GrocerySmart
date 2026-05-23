import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { config } from './config.js';
import { createItemPreview, cropCenteredProduct, prepareScanImage } from './images.js';
import { admin, requireMembership, requireUser } from './supabase.js';
import {
  embedVisualImage,
  findVisualMatches,
  VISUAL_MODEL_NAME,
  warmVisualEmbeddingModel,
} from './visual.js';

const app = express();
const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../mobile/dist');
const upload = multer({
  limits: {
    fileSize: 8 * 1024 * 1024,
  },
  storage: multer.memoryStorage(),
});
const temporaryScanTtlMs = 15 * 60 * 1000;

type TemporaryScanAssets = {
  createdAt: number;
  itemPreview: Buffer;
  prepared: Buffer;
  shopId: string;
};

const temporaryScanAssets = new Map<string, TemporaryScanAssets>();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

const productInput = z.object({
  brand: z.string().trim().max(160).optional(),
  category: z.string().trim().max(160).optional(),
  name: z.string().trim().min(1).max(240),
  note: z.string().trim().max(500).optional(),
  priceVariants: z.array(z.object({
    label: z.string().trim().min(1).max(80),
    sellingPrice: z.number().finite().min(0),
  })).max(8).default([]),
  sellingPrice: z.number().finite().min(0),
});

const productCreateInput = productInput.extend({
  referenceScanIds: z.array(z.string().uuid()).min(1).max(2).optional(),
});

const productUpdateInput = productInput.extend({
  scanId: z.string().uuid().optional(),
});

async function uploadImage(shopId: string, group: string, content: Buffer, extension = 'jpg') {
  const path = `${shopId}/${group}/${randomUUID()}.${extension}`;
  const { error } = await admin.storage.from(config.SUPABASE_STORAGE_BUCKET).upload(path, content, {
    cacheControl: '3600',
    contentType: 'image/jpeg',
    upsert: false,
  });

  if (error) {
    throw error;
  }

  return admin.storage.from(config.SUPABASE_STORAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

function storedObjectPath(url: string | null) {
  if (!url) {
    return undefined;
  }

  const marker = `/storage/v1/object/public/${config.SUPABASE_STORAGE_BUCKET}/`;
  const markerIndex = new URL(url).pathname.indexOf(marker);
  if (markerIndex < 0) {
    return undefined;
  }

  return decodeURIComponent(new URL(url).pathname.slice(markerIndex + marker.length));
}

async function removeStoredImages(urls: Array<string | null>) {
  const paths = urls
    .map(storedObjectPath)
    .filter((path): path is string => Boolean(path));

  if (!paths.length) {
    return;
  }

  const { error } = await admin.storage.from(config.SUPABASE_STORAGE_BUCKET).remove(paths);
  if (error) {
    throw error;
  }
}

function pruneTemporaryScanAssets() {
  const expiresBefore = Date.now() - temporaryScanTtlMs;

  for (const [scanId, assets] of temporaryScanAssets) {
    if (assets.createdAt < expiresBefore) {
      temporaryScanAssets.delete(scanId);
    }
  }
}

function getTemporaryScanAssets(scanId: string, shopId: string) {
  pruneTemporaryScanAssets();
  const assets = temporaryScanAssets.get(scanId);

  if (!assets || assets.shopId !== shopId) {
    throw Object.assign(
      new Error('Ảnh quét tạm đã hết hạn. Hãy quét lại để xác nhận hoặc tạo sản phẩm.'),
      { status: 410 },
    );
  }

  return assets;
}

async function getScanOrThrow(scanId: string, shopId: string) {
  const { data, error } = await admin
    .from('scan_events')
    .select('*')
    .eq('id', scanId)
    .eq('shop_id', shopId)
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    throw Object.assign(new Error('Scan event not found.'), { status: 404 });
  }
  return data;
}

async function keepLatestReferences(productId: string, maxReferences = 2) {
  const { data, error } = await admin
    .from('product_embeddings')
    .select('id, created_at, product_image_id, product_images(cropped_image_url, original_image_url)')
    .eq('product_id', productId)
    .eq('model_name', VISUAL_MODEL_NAME)
    .order('created_at', { ascending: true });

  if (error) {
    throw error;
  }

  const referenceGroups = new Map<string, {
    createdAt: string;
    embeddingIds: string[];
    image?: {
      cropped_image_url: string | null;
      original_image_url: string | null;
    };
    imageId?: string;
  }>();

  for (const reference of data ?? []) {
    const key = reference.product_image_id ?? reference.id;
    const image = Array.isArray(reference.product_images)
      ? reference.product_images[0]
      : reference.product_images;
    const group = referenceGroups.get(key);

    if (group) {
      group.embeddingIds.push(reference.id);
      continue;
    }

    referenceGroups.set(key, {
      createdAt: reference.created_at,
      embeddingIds: [reference.id],
      image: image ?? undefined,
      imageId: reference.product_image_id ?? undefined,
    });
  }

  const staleGroups = [...referenceGroups.values()]
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .slice(0, Math.max(0, referenceGroups.size - maxReferences));
  if (!staleGroups.length) {
    return;
  }

  await removeStoredImages(
    staleGroups.flatMap((group) => [
      group.image?.cropped_image_url ?? null,
      group.image?.original_image_url ?? null,
    ]),
  );

  const staleImageIds = staleGroups
    .map((group) => group.imageId)
    .filter((imageId): imageId is string => Boolean(imageId));
  const staleEmbeddingIds = staleGroups
    .filter((group) => !group.imageId)
    .flatMap((group) => group.embeddingIds);

  if (staleImageIds.length) {
    const { error: deleteImageError } = await admin.from('product_images').delete().in('id', staleImageIds);
    if (deleteImageError) {
      throw deleteImageError;
    }
  }

  if (staleEmbeddingIds.length) {
    const { error: deleteEmbeddingError } = await admin.from('product_embeddings').delete().in('id', staleEmbeddingIds);
    if (deleteEmbeddingError) {
      throw deleteEmbeddingError;
    }
  }
}

async function storeReference(input: {
  createdBy: string;
  productId: string;
  scan: Record<string, unknown>;
  shopId: string;
}) {
  const scanId = z.string().uuid().parse(input.scan.id);
  const assets = getTemporaryScanAssets(scanId, input.shopId);
  const [originalImageUrl, croppedImageUrl] = await Promise.all([
    uploadImage(input.shopId, 'references/original', assets.prepared),
    uploadImage(input.shopId, 'references/cropped', assets.itemPreview),
  ]);
  const { data: image, error: imageError } = await admin
    .from('product_images')
    .insert({
      created_by: input.createdBy,
      cropped_image_url: croppedImageUrl,
      is_verified: true,
      original_image_url: originalImageUrl,
      product_id: input.productId,
      quality_score: input.scan.quality_score,
      shop_id: input.shopId,
      source: 'confirmed_scan',
    })
    .select('id')
    .single();

  if (imageError) {
    throw imageError;
  }

  const embedding = await embedVisualImage(assets.itemPreview);
  const { error: embeddingError } = await admin.from('product_embeddings').insert({
    embedding,
    model_name: VISUAL_MODEL_NAME,
    product_id: input.productId,
    product_image_id: image.id,
    shop_id: input.shopId,
    visual_signature: input.scan.visual_signature,
  });

  if (embeddingError) {
    throw embeddingError;
  }

  const { error: productImageError } = await admin
    .from('products')
    .update({ main_image_url: croppedImageUrl, updated_at: new Date().toISOString() })
    .eq('id', input.productId)
    .eq('shop_id', input.shopId);

  if (productImageError) {
    throw productImageError;
  }

  await keepLatestReferences(input.productId);

  return {
    croppedImageUrl,
    imageId: image.id,
    originalImageUrl,
  };
}

app.get('/health', (_request, response) => response.json({ ok: true }));

app.get('/warmup', async (_request, response, next) => {
  try {
    const startedAt = performance.now();
    await warmVisualEmbeddingModel();
    response.json({
      model: VISUAL_MODEL_NAME,
      ok: true,
      warmupMs: Math.round(performance.now() - startedAt),
    });
  } catch (error) {
    next(error);
  }
});

app.get('/api/products/:productId/references', async (request, response, next) => {
  try {
    const productId = z.string().uuid().parse(request.params.productId);
    const user = await requireUser(request.headers.authorization);
    const { data: product, error: productError } = await admin
      .from('products')
      .select('id, shop_id')
      .eq('id', productId)
      .maybeSingle();

    if (productError) {
      throw productError;
    }
    if (!product) {
      throw Object.assign(new Error('Product not found.'), { status: 404 });
    }

    await requireMembership(product.shop_id, user.id);
    await keepLatestReferences(product.id);
    const { data, error } = await admin
      .from('product_embeddings')
      .select('id, created_at, product_image_id, product_images(cropped_image_url, original_image_url)')
      .eq('product_id', product.id)
      .eq('shop_id', product.shop_id)
      .eq('model_name', VISUAL_MODEL_NAME)
      .order('created_at', { ascending: false });

    if (error) {
      throw error;
    }

    const references = [];
    const seenImageIds = new Set<string>();
    for (const reference of data ?? []) {
      const key = reference.product_image_id ?? reference.id;
      if (seenImageIds.has(key)) {
        continue;
      }
      seenImageIds.add(key);
        const image = Array.isArray(reference.product_images)
          ? reference.product_images[0]
          : reference.product_images;

      references.push({
          createdAt: reference.created_at,
          id: reference.id,
          imageUrl: image?.cropped_image_url ?? image?.original_image_url ?? null,
      });
    }

    response.json({ references: references.slice(0, 2) });
  } catch (error) {
    next(error);
  }
});

app.put('/api/products/:productId', async (request, response, next) => {
  try {
    const productId = z.string().uuid().parse(request.params.productId);
    const input = productUpdateInput.parse(request.body);
    const user = await requireUser(request.headers.authorization);
    const { data: product, error: productError } = await admin
      .from('products')
      .select('id, shop_id, selling_price, main_image_url')
      .eq('id', productId)
      .maybeSingle();
    if (productError) {
      throw productError;
    }
    if (!product) {
      throw Object.assign(new Error('Product not found.'), { status: 404 });
    }

    const role = await requireMembership(product.shop_id, user.id);
    if (role !== 'owner') {
      throw Object.assign(new Error('Only the shop owner can update products.'), { status: 403 });
    }

    const { error: updateError } = await admin
      .from('products')
      .update({
        category: input.category,
        name: input.name,
        selling_price: input.sellingPrice,
        updated_at: new Date().toISOString(),
      })
      .eq('id', product.id);
    if (updateError) {
      throw updateError;
    }

    if (Number(product.selling_price) !== input.sellingPrice) {
      const { error: historyError } = await admin.from('price_history').insert({
        changed_by: user.id,
        new_price: input.sellingPrice,
        old_price: product.selling_price,
        product_id: product.id,
        shop_id: product.shop_id,
      });
      if (historyError) {
        throw historyError;
      }
    }

    const { error: clearVariantError } = await admin
      .from('product_price_variants')
      .delete()
      .eq('product_id', product.id);
    if (clearVariantError) {
      throw clearVariantError;
    }
    if (input.priceVariants.length) {
      const { error: variantError } = await admin.from('product_price_variants').insert(
        input.priceVariants.map((variant) => ({
          label: variant.label,
          product_id: product.id,
          selling_price: variant.sellingPrice,
          shop_id: product.shop_id,
        })),
      );
      if (variantError) {
        throw variantError;
      }
    }

    if (input.scanId) {
      const scan = await getScanOrThrow(input.scanId, product.shop_id);
      const reference = await storeReference({
        createdBy: user.id,
        productId: product.id,
        scan,
        shopId: product.shop_id,
      });
      temporaryScanAssets.delete(input.scanId);
    }

    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.delete('/api/products/:productId', async (request, response, next) => {
  try {
    const productId = z.string().uuid().parse(request.params.productId);
    const user = await requireUser(request.headers.authorization);
    const { data: product, error: productError } = await admin
      .from('products')
      .select('id, shop_id, main_image_url')
      .eq('id', productId)
      .maybeSingle();
    if (productError) {
      throw productError;
    }
    if (!product) {
      throw Object.assign(new Error('Product not found.'), { status: 404 });
    }

    const role = await requireMembership(product.shop_id, user.id);
    if (role !== 'owner') {
      throw Object.assign(new Error('Only the shop owner can delete products.'), { status: 403 });
    }

    const [{ data: images, error: imageLookupError }, { data: scans, error: scanLookupError }] = await Promise.all([
      admin
        .from('product_images')
        .select('cropped_image_url, original_image_url')
        .eq('product_id', product.id),
      admin
        .from('scan_events')
        .select('cropped_image_url, original_image_url')
        .eq('selected_product_id', product.id),
    ]);
    if (imageLookupError) {
      throw imageLookupError;
    }
    if (scanLookupError) {
      throw scanLookupError;
    }
    await removeStoredImages([
      product.main_image_url,
      ...(images ?? []).flatMap((image) => [image.cropped_image_url, image.original_image_url]),
      ...(scans ?? []).flatMap((scan) => [scan.cropped_image_url, scan.original_image_url]),
    ]);

    const { error: scanDeleteError } = await admin
      .from('scan_events')
      .delete()
      .eq('selected_product_id', product.id);
    if (scanDeleteError) {
      throw scanDeleteError;
    }
    const { error: deleteError } = await admin.from('products').delete().eq('id', product.id);
    if (deleteError) {
      throw deleteError;
    }

    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get('/api/scans/:scanId/preview', async (request, response, next) => {
  try {
    const scanId = z.string().uuid().parse(request.params.scanId);
    const user = await requireUser(request.headers.authorization);
    const { data: scan, error } = await admin
      .from('scan_events')
      .select('id, shop_id')
      .eq('id', scanId)
      .maybeSingle();

    if (error) {
      throw error;
    }
    if (!scan) {
      throw Object.assign(new Error('Scan event not found.'), { status: 404 });
    }

    await requireMembership(scan.shop_id, user.id);
    const assets = getTemporaryScanAssets(scan.id, scan.shop_id);
    response.type('image/jpeg').send(assets.itemPreview);
  } catch (error) {
    next(error);
  }
});

app.post('/api/scans', upload.single('image'), async (request, response, next) => {
  try {
    const startedAt = performance.now();
    console.info('scan.request.received', {
      contentLength: request.headers['content-length'],
      hasAuthorization: Boolean(request.headers.authorization),
      hasImage: Boolean(request.file?.buffer),
    });
    const shopId = z.string().uuid().parse(request.body.shopId);
    const scanPurpose = request.body.purpose === 'reference' ? 'reference' : 'lookup';
    const user = await requireUser(request.headers.authorization);
    await requireMembership(shopId, user.id);
    if (!request.file?.buffer) {
      throw Object.assign(new Error('Image file is required.'), { status: 400 });
    }

    const prepared = await prepareScanImage(request.file.buffer);
    const preparedAt = performance.now();
    const cropped = await cropCenteredProduct(prepared);
    const croppedAt = performance.now();
    const itemPreview = await createItemPreview(cropped);
    const previewAt = performance.now();
    const embedding = scanPurpose === 'lookup' ? await embedVisualImage(itemPreview) : undefined;
    const embeddingAt = performance.now();

    const scanInsert = admin
      .from('scan_events')
      .insert({
        bounding_box: [50, 50, 950, 950],
        quality_score: 1,
        result_status: 'matched',
        shop_id: shopId,
        user_id: user.id,
      })
      .select('id')
      .single()
      .then((result) => ({ ...result, finishedAt: performance.now() }));
    const matchLookup = scanPurpose === 'reference'
      ? Promise.resolve({ finishedAt: performance.now(), results: [] })
      : findVisualMatches(
        shopId,
        embedding ?? [],
        config.SCAN_MATCH_COUNT,
        config.SCAN_MATCH_THRESHOLD,
      ).then((results) => ({ finishedAt: performance.now(), results }));
    const [{ data: scan, error: scanError, finishedAt: scanFinishedAt }, match] = await Promise.all([scanInsert, matchLookup]);
    if (scanError) {
      throw scanError;
    }
    temporaryScanAssets.set(scan.id, {
      createdAt: Date.now(),
      itemPreview,
      prepared,
      shopId,
    });
    pruneTemporaryScanAssets();

    const finishedAt = Math.max(scanFinishedAt, match.finishedAt);
    const results = match.results;
    const best = results[0]?.similarity ?? 0;
    const serverTimings = {
      crop: Math.round(croppedAt - preparedAt),
      embedding: Math.round(embeddingAt - previewAt),
      match: Math.round(match.finishedAt - embeddingAt),
      prepare: Math.round(preparedAt - startedAt),
      preview: Math.round(previewAt - croppedAt),
      scanWrite: Math.round(scanFinishedAt - embeddingAt),
      total: Math.round(finishedAt - startedAt),
    };

    response.setHeader(
      'Server-Timing',
      Object.entries(serverTimings)
        .map(([name, duration]) => `${name};dur=${duration}`)
        .join(', '),
    );
    response.status(201).json({
      analysis: {
        label: 'Sản phẩm giữa khung hình',
        qualityScore: 1,
        signature: VISUAL_MODEL_NAME,
      },
      matchLevel:
        best >= config.HIGH_CONFIDENCE_THRESHOLD ? 'high' : best >= config.SCAN_MATCH_THRESHOLD ? 'medium' : 'low',
      results,
      scanId: scan.id,
    });
    console.info('scan.completed', {
      cropMs: serverTimings.crop,
      embeddingMs: serverTimings.embedding,
      matchMs: serverTimings.match,
      prepareMs: serverTimings.prepare,
      previewMs: serverTimings.preview,
      scanWriteMs: serverTimings.scanWrite,
      totalMs: serverTimings.total,
      visualLookupMs: Math.round(finishedAt - previewAt),
    });
  } catch (error) {
    next(error);
  }
});

app.post('/api/scans/:scanId/confirm', async (request, response, next) => {
  try {
    const scanId = z.string().uuid().parse(request.params.scanId);
    const productId = z.string().uuid().parse(request.body.productId);
    const user = await requireUser(request.headers.authorization);
    const { data: product, error: productError } = await admin
      .from('products')
      .select('id, shop_id')
      .eq('id', productId)
      .maybeSingle();
    if (productError) {
      throw productError;
    }
    if (!product) {
      throw Object.assign(new Error('Product not found.'), { status: 404 });
    }

    await requireMembership(product.shop_id, user.id);
    const scan = await getScanOrThrow(scanId, product.shop_id);
    await storeReference({ createdBy: user.id, productId, scan, shopId: product.shop_id });
    temporaryScanAssets.delete(scanId);
    const { error } = await admin
      .from('scan_events')
      .update({ result_status: 'confirmed', selected_product_id: productId })
      .eq('id', scanId);
    if (error) {
      throw error;
    }

    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.post('/api/scans/:scanId/products', async (request, response, next) => {
  try {
    const scanId = z.string().uuid().parse(request.params.scanId);
    const input = productCreateInput.parse(request.body);
    const user = await requireUser(request.headers.authorization);
    const referenceScanIds = [...new Set([scanId, ...(input.referenceScanIds ?? [])])].slice(0, 2);
    if (referenceScanIds.length < 1) {
      throw Object.assign(new Error('Cần chụp ít nhất 1 ảnh nhận diện trước khi tạo sản phẩm mới.'), { status: 400 });
    }
    const { data: scanBase, error: scanError } = await admin
      .from('scan_events')
      .select('*')
      .in('id', referenceScanIds);
    if (scanError) {
      throw scanError;
    }
    if ((scanBase ?? []).length !== referenceScanIds.length) {
      throw Object.assign(new Error('Scan event not found.'), { status: 404 });
    }
    const scansById = new Map((scanBase ?? []).map((scan) => [scan.id, scan]));
    const referenceScans = referenceScanIds.map((referenceScanId) => scansById.get(referenceScanId)).filter(Boolean);
    const firstScan = referenceScans[0];
    if (!firstScan) {
      throw Object.assign(new Error('Scan event not found.'), { status: 404 });
    }

    const role = await requireMembership(firstScan.shop_id, user.id);
    if (role !== 'owner') {
      throw Object.assign(new Error('Only the shop owner can create priced products.'), { status: 403 });
    }
    if (referenceScans.some((scan) => scan?.shop_id !== firstScan.shop_id)) {
      throw Object.assign(new Error('All reference scans must belong to the same shop.'), { status: 400 });
    }

    const { data: product, error: productError } = await admin
      .from('products')
      .insert({
        brand: input.brand,
        category: input.category,
        created_by: user.id,
        name: input.name,
        note: input.note,
        selling_price: input.sellingPrice,
        shop_id: firstScan.shop_id,
      })
      .select('id, shop_id')
      .single();
    if (productError) {
      throw productError;
    }

    if (input.priceVariants.length) {
      const { error: variantError } = await admin.from('product_price_variants').insert(
        input.priceVariants.map((variant) => ({
          label: variant.label,
          product_id: product.id,
          selling_price: variant.sellingPrice,
          shop_id: product.shop_id,
        })),
      );
      if (variantError) {
        throw variantError;
      }
    }

    for (const scan of referenceScans) {
      await storeReference({
        createdBy: user.id,
        productId: product.id,
        scan,
        shopId: product.shop_id,
      });
    }
    for (const referenceScanId of referenceScanIds) {
      temporaryScanAssets.delete(referenceScanId);
    }
    const { error: updateError } = await admin
      .from('scan_events')
      .update({ result_status: 'created_new', selected_product_id: product.id })
      .in('id', referenceScanIds);
    if (updateError) {
      throw updateError;
    }

    response.status(201).json({ productId: product.id });
  } catch (error) {
    next(error);
  }
});

app.use(express.static(webRoot));

app.use((error: Error & { status?: number }, _request: Request, response: Response, _next: NextFunction) => {
  console.error(error);
  response.status(error.status ?? 500).json({ error: error.message || 'Unexpected server error.' });
});

app.listen(config.PORT, () => {
  console.log(`GrocerySmart API listening on http://localhost:${config.PORT}`);
  warmVisualEmbeddingModel()
    .then(() => console.log(`Visual embedding model ready: ${VISUAL_MODEL_NAME}`))
    .catch((error) => console.warn('Visual embedding model warmup failed.', error));
});
