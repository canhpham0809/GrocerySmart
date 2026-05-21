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

app.use(cors());
app.use(express.json({ limit: '1mb' }));

const productInput = z.object({
  brand: z.string().trim().max(160).optional(),
  category: z.string().trim().max(160).optional(),
  name: z.string().trim().min(1).max(240),
  note: z.string().trim().max(500).optional(),
  sellingPrice: z.number().finite().min(0),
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

async function storeReference(input: {
  createdBy: string;
  productId: string;
  scan: Record<string, unknown>;
  shopId: string;
}) {
  const { data: image, error: imageError } = await admin
    .from('product_images')
    .insert({
      created_by: input.createdBy,
      cropped_image_url: input.scan.cropped_image_url,
      is_verified: true,
      original_image_url: input.scan.original_image_url,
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

  if (!input.scan.cropped_image_url) {
    throw new Error('The confirmed scan has no product image.');
  }
  const imageResponse = await fetch(String(input.scan.cropped_image_url));
  if (!imageResponse.ok) {
    throw new Error('Could not read confirmed scan image.');
  }
  const embedding = await embedVisualImage(Buffer.from(await imageResponse.arrayBuffer()));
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

  return image.id;
}

app.get('/health', (_request, response) => response.json({ ok: true }));

app.post('/api/scans', upload.single('image'), async (request, response, next) => {
  try {
    const startedAt = performance.now();
    console.info('scan.request.received', {
      contentLength: request.headers['content-length'],
      hasAuthorization: Boolean(request.headers.authorization),
      hasImage: Boolean(request.file?.buffer),
    });
    const shopId = z.string().uuid().parse(request.body.shopId);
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
    const [originalImageUrl, croppedImageUrl, embedding] = await Promise.all([
      uploadImage(shopId, 'scans/original', prepared),
      uploadImage(shopId, 'scans/cropped', itemPreview),
      embedVisualImage(itemPreview),
    ]);
    const assetsAt = performance.now();

    const { data: scan, error: scanError } = await admin
      .from('scan_events')
      .insert({
        bounding_box: [50, 50, 950, 950],
        cropped_image_url: croppedImageUrl,
        original_image_url: originalImageUrl,
        quality_score: 1,
        result_status: 'matched',
        shop_id: shopId,
        user_id: user.id,
      })
      .select('id')
      .single();
    if (scanError) {
      throw scanError;
    }

    const results = await findVisualMatches(
      shopId,
      embedding,
      config.SCAN_MATCH_COUNT,
      config.SCAN_MATCH_THRESHOLD,
    );
    const finishedAt = performance.now();
    const best = results[0]?.similarity ?? 0;

    response.status(201).json({
      analysis: {
        label: 'Sản phẩm giữa khung hình',
        qualityScore: 1,
        signature: VISUAL_MODEL_NAME,
      },
      matchLevel:
        best >= config.HIGH_CONFIDENCE_THRESHOLD ? 'high' : best >= config.SCAN_MATCH_THRESHOLD ? 'medium' : 'low',
      croppedImageUrl,
      originalImageUrl,
      results,
      scanId: scan.id,
    });
    console.info('scan.completed', {
      assetsAndEmbeddingMs: Math.round(assetsAt - previewAt),
      cropMs: Math.round(croppedAt - preparedAt),
      visualLookupMs: Math.round(finishedAt - previewAt),
      prepareMs: Math.round(preparedAt - startedAt),
      previewMs: Math.round(previewAt - croppedAt),
      totalMs: Math.round(finishedAt - startedAt),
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
    const input = productInput.parse(request.body);
    const user = await requireUser(request.headers.authorization);
    const { data: scanBase, error: scanError } = await admin
      .from('scan_events')
      .select('*')
      .eq('id', scanId)
      .maybeSingle();
    if (scanError) {
      throw scanError;
    }
    if (!scanBase) {
      throw Object.assign(new Error('Scan event not found.'), { status: 404 });
    }

    const role = await requireMembership(scanBase.shop_id, user.id);
    if (role !== 'owner') {
      throw Object.assign(new Error('Only the shop owner can create priced products.'), { status: 403 });
    }

    const { data: product, error: productError } = await admin
      .from('products')
      .insert({
        brand: input.brand,
        category: input.category,
        created_by: user.id,
        main_image_url: scanBase.cropped_image_url,
        name: input.name,
        note: input.note,
        selling_price: input.sellingPrice,
        shop_id: scanBase.shop_id,
      })
      .select('id, shop_id')
      .single();
    if (productError) {
      throw productError;
    }

    await storeReference({
      createdBy: user.id,
      productId: product.id,
      scan: scanBase,
      shopId: product.shop_id,
    });
    const { error: updateError } = await admin
      .from('scan_events')
      .update({ result_status: 'created_new', selected_product_id: product.id })
      .eq('id', scanId);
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
