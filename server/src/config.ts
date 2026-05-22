import { config as loadEnv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

loadEnv({
  path: resolve(dirname(fileURLToPath(import.meta.url)), '../../.env'),
});

const schema = z.object({
  GEMINI_API_KEY: z.string().min(1),
  GEMINI_EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(768),
  GEMINI_EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  GEMINI_VISION_MODEL: z.string().default('gemini-2.5-flash-lite'),
  HIGH_CONFIDENCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.9),
  PORT: z.coerce.number().int().positive().default(4000),
  SCAN_MATCH_COUNT: z.coerce.number().int().min(1).max(10).default(3),
  SCAN_MATCH_THRESHOLD: z.coerce.number().min(0).max(1).default(0.45),
  SUPABASE_SECRET_KEY: z.string().min(1),
  SUPABASE_STORAGE_BUCKET: z.string().default('product-images'),
  SUPABASE_URL: z.string().url(),
});

export const config = schema.parse(process.env);
