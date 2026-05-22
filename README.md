---
title: GrocerySmart Scan API
colorFrom: green
colorTo: blue
sdk: docker
app_port: 4000
---

# GrocerySmart

MVP mobile app for the concept in `concept_visual_product_lookup.md`:

- Supabase Auth, shop membership, products, product images, price history.
- Expo camera flow to scan a product and show the best product suggestions.
- Local CLIP visual embeddings for the realtime photo lookup path.
- Human confirmation that stores the confirmed image and embedding as training data.

## Architecture

`mobile/` is an Expo React Native app. It talks directly to Supabase for authenticated product CRUD and calls `server/` for image scanning.

`server/` is a small Node API. It keeps server-only credentials off the mobile device, prepares a centered product crop, uploads images to Supabase Storage, creates visual embeddings, and records scan confirmation events.

The realtime scan route avoids a remote Gemini Vision call. It assumes the product to scan is near the image center, builds a real crop and white product preview, embeds that image with the local `Xenova/clip-vit-base-patch32` model, and compares it with confirmed CLIP references. The first server run may download and warm the model; warm inference is much faster after it is cached. References created by the older Gemini text-embedding path are not used by this fast lookup until the product gets a new confirmed scan or is created from a new scan.

## Environment variables

Fill the root `.env` file before running the app. `mobile/app.config.js` and the API config both load that root file when npm workspaces start from their child project directories.

| Variable | Used by | Required | Purpose |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | mobile | yes | Supabase project URL. |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | mobile | yes | Supabase publishable client key. |
| `EXPO_PUBLIC_API_URL` | mobile | yes | URL of the local or deployed scan API. Use your LAN IP instead of `localhost` on a physical phone. |
| `PORT` | server | yes | Port for the Node API. |
| `SUPABASE_URL` | server | yes | Same Supabase project URL. |
| `SUPABASE_SECRET_KEY` | server | yes | Supabase server secret/service-role key. Never expose it to Expo. |
| `SUPABASE_STORAGE_BUCKET` | server | yes | Storage bucket for original and cropped product images. Default: `product-images`. |
| `GEMINI_API_KEY` | server | yes | Gemini API key from Google AI Studio. |
| `GEMINI_VISION_MODEL` | server | yes | Gemini image-understanding model kept for the non-realtime Gemini helper path. Default: `gemini-2.5-flash-lite`. |
| `GEMINI_EMBEDDING_MODEL` | server | yes | Gemini embedding model. Default: `gemini-embedding-001`. |
| `GEMINI_EMBEDDING_DIMENSIONS` | server/schema | yes | Vector size. Keep it at `768` unless you also update `supabase/schema.sql`. |
| `SCAN_MATCH_COUNT` | server | no | Number of suggested matches. Default: `3`. |
| `SCAN_MATCH_THRESHOLD` | server | no | Minimum raw visual similarity kept for a scan suggestion. Default: `0.45`. |
| `HIGH_CONFIDENCE_THRESHOLD` | server | no | Raw visual similarity threshold used to classify a likely top match in the UI. Default: `0.9`. |

## Setup

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the Supabase SQL editor.
3. Confirm the `product-images` Storage bucket exists. The schema creates it as a public bucket for the MVP.
4. Fill `.env`.
5. Install dependencies from the repository root:

```powershell
npm install
```

6. Start the API:

```powershell
npm run dev:server
```

7. Start Expo in another terminal:

```powershell
npm run dev:mobile
```

## Deploy scan API to Hugging Face Spaces

Use a Docker Space for the `server/` API. This repository includes a root `Dockerfile`, and the README metadata exposes the Express port as `4000`.

1. Create a new Hugging Face Space and choose `Docker` as the SDK.
2. Push this repository to the Space git repository.
3. In the Space `Settings`, add these runtime secrets:
   - `SUPABASE_SECRET_KEY`
   - `GEMINI_API_KEY`
4. Add these runtime variables:
   - `SUPABASE_URL`
   - `PORT=4000`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` if the web frontend should use a Supabase publishable key different from the MVP default baked into the Docker build.
   - `EXPO_PUBLIC_SUPABASE_URL` if the web frontend should use a Supabase URL different from `SUPABASE_URL`.
5. Add these optional runtime variables if you want values different from defaults:
   - `SUPABASE_STORAGE_BUCKET=product-images`
   - `GEMINI_VISION_MODEL=gemini-2.5-flash-lite`
   - `GEMINI_EMBEDDING_MODEL=gemini-embedding-001`
   - `GEMINI_EMBEDDING_DIMENSIONS=768`
   - `SCAN_MATCH_COUNT=3`
   - `SCAN_MATCH_THRESHOLD=0.45`
   - `HIGH_CONFIDENCE_THRESHOLD=0.9`
6. Wait for the Space build to finish, then test `/health` on the public Space URL.
7. Build the native mobile app with `EXPO_PUBLIC_API_URL` set to the Space URL so scans call the hosted API instead of a development machine. The Docker Space also exports and serves the web frontend from `/`; its web scan API requests use the same Space origin when `EXPO_PUBLIC_API_URL` is not set at Docker build time.

Keep the Space public or otherwise reachable by the installed mobile app. A free Space may sleep when unused, so the first scan after idle time can be slower while the API and visual model warm up.

## MVP flow

1. Sign up or log in with email and password.
2. Create the first shop.
3. Add a few products manually.
4. Scan a product. Use `Chọn sản phẩm đã có` to attach that scan to a manual product, or use `Tạo sản phẩm từ ảnh` for a brand new product.
5. Confirm scans so local visual reference embeddings accumulate.
6. Scan again to see top visual suggestions and the selling price.

Only shop owners can create products or change prices in this MVP. Staff can sign in, scan, search products, and confirm matches once they are added to `shop_members`.
