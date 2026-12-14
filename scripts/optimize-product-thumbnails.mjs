/**
 * Smart Honda — One-Time & Reusable Product Thumbnail + Medium WebP Generator
 *
 * Generates optimised 160x120px WebP thumbnails (`__thumbs/<stem>.webp`) and
 * 640x480px WebP medium previews (`__medium/<stem>.webp`) for all existing product
 * and model images in the private `product-photos` Supabase Storage bucket.
 *
 * Strictly additive & idempotent:
 * - Never overwrites or deletes original high-resolution images.
 * - Never modifies database records or `products.photo_url` mappings.
 * - Sets immutable 1-year `cacheControl: "31536000"` on all generated derivatives.
 *
 * Usage:
 *   node scripts/optimize-product-thumbnails.mjs --workspace honda             (dry-run)
 *   node scripts/optimize-product-thumbnails.mjs --workspace honda --execute   (generate & upload)
 *   node scripts/optimize-product-thumbnails.mjs --workspace honda --execute --force
 */

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

const STORAGE_BUCKET = "product-photos";
const IMMUTABLE_CACHE_CONTROL = "31536000";
const THUMB_W = 160;
const THUMB_H = 120;
const MEDIUM_W = 640;
const MEDIUM_H = 480;

function parseArgs(argv) {
  const args = {
    workspace: "honda",
    execute: false,
    force: false,
    concurrency: 5,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--workspace" && argv[i + 1]) args.workspace = argv[++i];
    else if (a === "--execute") args.execute = true;
    else if (a === "--dry-run") args.execute = false;
    else if (a === "--force") args.force = true;
    else if (a === "--concurrency" && argv[i + 1]) {
      args.concurrency = Math.max(1, Math.min(10, Number(argv[++i]) || 5));
    }
  }
  return args;
}

function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return {};
  const parsed = {};
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m) parsed[m[1]] = m[2];
  }
  return parsed;
}

function createSupabaseFetch(apiKey) {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (
      (apiKey.startsWith("sb_publishable_") || apiKey.startsWith("sb_secret_")) &&
      headers.get("Authorization") === `Bearer ${apiKey}`
    ) {
      headers.delete("Authorization");
    }
    headers.set("apikey", apiKey);
    return fetch(input, { ...init, headers });
  };
}

function createAdminSupabase() {
  const dotEnv = loadDotEnv();
  const url = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    dotEnv.SUPABASE_URL ||
    dotEnv.VITE_SUPABASE_URL ||
    ""
  ).trim();
  const key = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    dotEnv.SUPABASE_SECRET_KEY ||
    dotEnv.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();
  if (!url || !key) {
    throw new Error(
      "Missing SUPABASE_URL or SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY in environment or .env.",
    );
  }
  return createClient(url, key, {
    global: { fetch: createSupabaseFetch(key) },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

function derivativePath(originalPath, kind) {
  const clean = originalPath.trim().replace(/^\/+/, "");
  const slashIdx = clean.lastIndexOf("/");
  const dir = slashIdx >= 0 ? clean.slice(0, slashIdx) : "";
  const file = slashIdx >= 0 ? clean.slice(slashIdx + 1) : clean;
  const dotIdx = file.lastIndexOf(".");
  const stem = dotIdx > 0 ? file.slice(0, dotIdx) : file;
  const folder = kind === "thumb" ? "__thumbs" : "__medium";
  return dir ? `${dir}/${folder}/${stem}.webp` : `${folder}/${stem}.webp`;
}

async function listFolderNames(supabase, folder) {
  const names = new Set();
  let offset = 0;
  const limit = 1000;
  while (true) {
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .list(folder, { limit, offset });
    if (error || !data || data.length === 0) break;
    for (const item of data) {
      if (item.name) names.add(item.name);
    }
    if (data.length < limit) break;
    offset += limit;
  }
  return names;
}

async function encodeVariant(buf, width, height, quality) {
  return sharp(buf)
    .rotate()
    .resize(width, height, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      withoutEnlargement: true,
    })
    .webp({ quality, alphaQuality: 90, effort: 5 })
    .toBuffer();
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  const results = new Array(items.length);
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      results[i] = await worker(items[i], i);
    }
  });
  await Promise.all(runners);
  return results;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const supabase = createAdminSupabase();

  const { data: ws, error: wsErr } = await supabase
    .from("workspaces")
    .select("id, slug, name")
    .eq("slug", args.workspace)
    .single();
  if (wsErr || !ws) {
    throw new Error(`Workspace "${args.workspace}" not found: ${wsErr?.message ?? ""}`);
  }

  const [{ data: products, error: pErr }, { data: models, error: mErr }] = await Promise.all([
    supabase.from("products").select("id, sku, name, photo_url").eq("workspace_id", ws.id),
    supabase.from("vehicle_models").select("id, name, image_url").eq("workspace_id", ws.id),
  ]);
  if (pErr) throw new Error(`Failed loading products: ${pErr.message}`);
  if (mErr) throw new Error(`Failed loading models: ${mErr.message}`);

  const allPaths = Array.from(
    new Set(
      [
        ...(products ?? []).map((p) => p.photo_url),
        ...(models ?? []).map((m) => m.image_url),
      ].filter((p) => typeof p === "string" && p.trim().length > 0 && !/^https?:\/\//i.test(p)),
    ),
  );

  const existingThumbs = await listFolderNames(supabase, `${ws.id}/__thumbs`);
  const existingMedium = await listFolderNames(supabase, `${ws.id}/__medium`);

  console.log(`Workspace: ${ws.name} (${ws.slug})`);
  console.log(
    `Products: ${(products ?? []).length} | Unique storage image paths: ${allPaths.length}`,
  );
  console.log(
    `Existing derivatives: ${existingThumbs.size} thumbs, ${existingMedium.size} medium | Mode: ${
      args.execute ? "EXECUTE" : "DRY-RUN"
    }`,
  );

  let origBytesTotal = 0;
  let thumbBytesTotal = 0;
  let mediumBytesTotal = 0;
  let uploadedThumbs = 0;
  let uploadedMedium = 0;
  let skipped = 0;
  let failed = 0;
  const maxDimSamples = [];

  await runPool(allPaths, args.concurrency, async (origPath) => {
    const thumbPath = derivativePath(origPath, "thumb");
    const mediumPath = derivativePath(origPath, "medium");
    const thumbName = path.posix.basename(thumbPath);
    const mediumName = path.posix.basename(mediumPath);

    const needThumb = args.force || !existingThumbs.has(thumbName);
    const needMedium = args.force || !existingMedium.has(mediumName);

    if (!needThumb && !needMedium) {
      skipped++;
      return;
    }

    const { data: blob, error: dlErr } = await supabase.storage
      .from(STORAGE_BUCKET)
      .download(origPath);
    if (dlErr || !blob) {
      failed++;
      console.error(`  [FAIL download] ${origPath}: ${dlErr?.message ?? "empty"}`);
      return;
    }

    const origBuf = Buffer.from(await blob.arrayBuffer());
    origBytesTotal += origBuf.length;

    try {
      const meta = await sharp(origBuf).metadata();
      if (maxDimSamples.length < 5) {
        maxDimSamples.push(
          `${path.posix.basename(origPath)} (${meta.width}x${meta.height}, ${(origBuf.length / 1024).toFixed(1)} KB, ${meta.format})`,
        );
      }

      const [thumbBuf, mediumBuf] = await Promise.all([
        needThumb ? encodeVariant(origBuf, THUMB_W, THUMB_H, 80) : Promise.resolve(null),
        needMedium ? encodeVariant(origBuf, MEDIUM_W, MEDIUM_H, 84) : Promise.resolve(null),
      ]);

      if (thumbBuf) thumbBytesTotal += thumbBuf.length;
      if (mediumBuf) mediumBytesTotal += mediumBuf.length;

      if (args.execute) {
        if (thumbBuf) {
          const { error: uErr } = await supabase.storage
            .from(STORAGE_BUCKET)
            .upload(thumbPath, thumbBuf, {
              contentType: "image/webp",
              cacheControl: IMMUTABLE_CACHE_CONTROL,
              upsert: true,
            });
          if (uErr) throw new Error(`thumb upload: ${uErr.message}`);
          uploadedThumbs++;
        }
        if (mediumBuf) {
          const { error: uErr } = await supabase.storage
            .from(STORAGE_BUCKET)
            .upload(mediumPath, mediumBuf, {
              contentType: "image/webp",
              cacheControl: IMMUTABLE_CACHE_CONTROL,
              upsert: true,
            });
          if (uErr) throw new Error(`medium upload: ${uErr.message}`);
          uploadedMedium++;
        }
      }
    } catch (err) {
      failed++;
      console.error(`  [FAIL process] ${origPath}: ${err instanceof Error ? err.message : err}`);
    }
  });

  const processed = allPaths.length - skipped - failed;
  const kb = (b) => `${(b / 1024).toFixed(1)} KB`;
  const mb = (b) => `${(b / (1024 * 1024)).toFixed(2)} MB`;
  const savingsPct =
    origBytesTotal > 0 ? (((origBytesTotal - thumbBytesTotal) / origBytesTotal) * 100).toFixed(1) : "0";

  console.log("\n── Optimization Summary ──");
  console.log(`Processed unique images: ${processed} | Skipped (already optimized): ${skipped} | Failed: ${failed}`);
  if (maxDimSamples.length) {
    console.log(`Sample originals: ${maxDimSamples.join(" ; ")}`);
  }
  if (processed > 0) {
    console.log(
      `Original total: ${mb(origBytesTotal)} (avg ${kb(origBytesTotal / processed)})`,
    );
    console.log(
      `Thumbnail 160x120 WebP total: ${mb(thumbBytesTotal)} (avg ${kb(thumbBytesTotal / processed)}) — ${savingsPct}% smaller!`,
    );
    console.log(
      `Medium 640x480 WebP total: ${mb(mediumBytesTotal)} (avg ${kb(mediumBytesTotal / processed)})`,
    );
  }
  if (args.execute) {
    console.log(`Uploaded to Supabase Storage: ${uploadedThumbs} thumbs, ${uploadedMedium} medium previews`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
