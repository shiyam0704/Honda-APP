import { createSignedStorageUrls, uploadStorageFile } from "@/services/database";

/* ── Types & Deterministic Storage Path Helpers ───────────────────────────── */

export type ProductImageVariant = "thumb" | "medium" | "original";

export const THUMB_WIDTH = 160;
export const THUMB_HEIGHT = 120;
export const MEDIUM_WIDTH = 640;
export const MEDIUM_HEIGHT = 480;
export const IMMUTABLE_CACHE_CONTROL = "31536000";

const IMAGE_CACHE_NAME = "smart-honda-product-img-v1";
const SYNTHETIC_CACHE_ORIGIN = "https://cache.smarthonda.local/product-photos";
const SIGNED_URL_TTL_MS = 50 * 60_000; // Refresh signed URLs after 50m (server TTL is 60m)
const MAX_CONCURRENT_HIGH = 6;
const MAX_CONCURRENT_LOW = 3;

/**
 * Computes the deterministic storage path for a pre-generated derivative (`thumb` or `medium`).
 * Example:
 *   original: `ws123/abc-def.png`
 *   thumb:    `ws123/__thumbs/abc-def.webp`
 *   medium:   `ws123/__medium/abc-def.webp`
 *
 * Keeps `products.photo_url` untouched with zero DB schema changes.
 */
export function derivativeStoragePath(
  originalPath: string,
  variant: ProductImageVariant,
): string {
  const clean = originalPath.trim().replace(/^\/+/, "");
  if (variant === "original" || !clean) return clean;
  if (/^https?:\/\//i.test(clean)) return clean;

  const slashIdx = clean.lastIndexOf("/");
  const dir = slashIdx >= 0 ? clean.slice(0, slashIdx) : "";
  const file = slashIdx >= 0 ? clean.slice(slashIdx + 1) : clean;
  const dotIdx = file.lastIndexOf(".");
  const stem = dotIdx > 0 ? file.slice(0, dotIdx) : file;
  const folder = variant === "thumb" ? "__thumbs" : "__medium";
  return dir ? `${dir}/${folder}/${stem}.webp` : `${folder}/${stem}.webp`;
}

function cacheEntryKey(path: string, variant: ProductImageVariant): string {
  return `${variant}:${path}`;
}

function syntheticCacheUrl(path: string, variant: ProductImageVariant): string {
  return `${SYNTHETIC_CACHE_ORIGIN}/${variant}/${encodeURIComponent(path)}`;
}

/* ── Layer 1: Synchronous In-Memory ObjectURL Cache ───────────────────────── */

const memoryUrls = new Map<string, string>();
const inflightLoads = new Map<string, Promise<string | null>>();

/** Tracks storage paths whose derivative (`__thumbs` / `__medium`) was confirmed missing (404) this session. */
const missingDerivativePaths = new Set<string>();

/** Layer 3: Shared signed-URL pool with micro-batching across all modules. */
const signedUrlPool = new Map<string, { url: string; expiresAt: number }>();

export function getCachedProductImageSync(
  path: string | null | undefined,
  variant: ProductImageVariant = "thumb",
): string | null {
  if (!path) return null;
  const direct = memoryUrls.get(cacheEntryKey(path, variant));
  if (direct) return direct;
  // If requesting thumb/medium and higher-res is already in RAM, reuse instantly with 0 network!
  if (variant === "thumb") {
    return (
      memoryUrls.get(cacheEntryKey(path, "medium")) ??
      memoryUrls.get(cacheEntryKey(path, "original")) ??
      null
    );
  }
  if (variant === "medium") {
    return memoryUrls.get(cacheEntryKey(path, "original")) ?? null;
  }
  return null;
}

/** Returns the best already-cached preview image synchronously (for instant lightbox open!). */
export function getBestCachedPreviewSync(path: string | null | undefined): string | null {
  if (!path) return null;
  return (
    memoryUrls.get(cacheEntryKey(path, "original")) ??
    memoryUrls.get(cacheEntryKey(path, "medium")) ??
    memoryUrls.get(cacheEntryKey(path, "thumb")) ??
    null
  );
}

function storeMemoryBlob(path: string, variant: ProductImageVariant, blob: Blob): string {
  const key = cacheEntryKey(path, variant);
  const prev = memoryUrls.get(key);
  if (prev && prev.startsWith("blob:")) {
    // Keep existing valid object URL if already populated to prevent <img> flicker
    return prev;
  }
  const objUrl = URL.createObjectURL(blob);
  memoryUrls.set(key, objUrl);
  return objUrl;
}

/* ── Layer 2: Persistent Browser Cache API (Survives Refresh, Keyed by Path) ── */

async function openImageCache(): Promise<Cache | null> {
  if (typeof window === "undefined" || !("caches" in window)) return null;
  try {
    return await window.caches.open(IMAGE_CACHE_NAME);
  } catch {
    return null;
  }
}

async function readCacheApiBlob(
  path: string,
  variant: ProductImageVariant,
): Promise<Blob | null> {
  const cache = await openImageCache();
  if (!cache) return null;
  try {
    const match = await cache.match(syntheticCacheUrl(path, variant));
    if (!match || !match.ok) return null;
    return await match.blob();
  } catch {
    return null;
  }
}

async function writeCacheApiBlob(
  path: string,
  variant: ProductImageVariant,
  blob: Blob,
): Promise<void> {
  const cache = await openImageCache();
  if (!cache) return;
  try {
    const resp = new Response(blob, {
      status: 200,
      headers: {
        "Content-Type": blob.type || "image/webp",
        "Cache-Control": `public, max-age=${IMMUTABLE_CACHE_CONTROL}, immutable`,
      },
    });
    await cache.put(syntheticCacheUrl(path, variant), resp);
  } catch {
    // Quota exceeded or restricted storage — memory cache still functions
  }
}

/* ── Layer 3: Micro-Batched Signed URL Pool (Shared Across All Modules) ───── */

let pendingSignPaths = new Set<string>();
let pendingSignWaiters: { resolve: () => void }[] = [];
let signBatchTimer: ReturnType<typeof setTimeout> | null = null;

async function flushSignedUrlBatch(): Promise<void> {
  const paths = Array.from(pendingSignPaths);
  const waiters = pendingSignWaiters;
  pendingSignPaths = new Set();
  pendingSignWaiters = [];
  signBatchTimer = null;

  if (paths.length > 0) {
    try {
      const res = await createSignedStorageUrls({
        bucket: "product-photos",
        paths,
        expiresInSeconds: 3600,
      });
      if (res.ok && res.data) {
        const expiresAt = Date.now() + SIGNED_URL_TTL_MS;
        for (const item of res.data) {
          if (item.path && item.signedUrl && !item.error) {
            signedUrlPool.set(item.path, { url: item.signedUrl, expiresAt });
          } else if (item.path && item.error) {
            if (item.path.includes("/__thumbs/") || item.path.includes("/__medium/")) {
              missingDerivativePaths.add(item.path);
            }
          }
        }
      }
    } catch {
      // Network error — individual callers fall back gracefully
    }
  }
  for (const w of waiters) w.resolve();
}

export async function ensureSignedStorageUrls(
  paths: readonly string[],
): Promise<Record<string, string>> {
  const now = Date.now();
  const needed: string[] = [];
  for (const p of paths) {
    if (!p || /^https?:\/\//i.test(p)) continue;
    const hit = signedUrlPool.get(p);
    if (!hit || hit.expiresAt <= now) {
      needed.push(p);
    }
  }

  if (needed.length > 0) {
    for (const p of needed) pendingSignPaths.add(p);
    await new Promise<void>((resolve) => {
      pendingSignWaiters.push({ resolve });
      if (!signBatchTimer) {
        signBatchTimer = setTimeout(() => {
          void flushSignedUrlBatch();
        }, 35);
      }
    });
  }

  const out: Record<string, string> = {};
  for (const p of paths) {
    if (!p) continue;
    if (/^https?:\/\//i.test(p)) {
      out[p] = p;
      continue;
    }
    const hit = signedUrlPool.get(p);
    if (hit) out[p] = hit.url;
  }
  return out;
}

/* ── Layer 4: Priority Concurrency-Limited Network Queue ──────────────────── */

interface QueueTask {
  priority: "high" | "low";
  run: () => Promise<void>;
}

const highQueue: QueueTask[] = [];
const lowQueue: QueueTask[] = [];
let activeHigh = 0;
let activeLow = 0;

function pumpQueues() {
  while (activeHigh < MAX_CONCURRENT_HIGH && highQueue.length > 0) {
    const task = highQueue.shift()!;
    activeHigh++;
    task
      .run()
      .catch(() => {})
      .finally(() => {
        activeHigh--;
        pumpQueues();
      });
  }
  while (
    activeHigh < MAX_CONCURRENT_HIGH &&
    activeLow < MAX_CONCURRENT_LOW &&
    lowQueue.length > 0
  ) {
    const task = lowQueue.shift()!;
    activeLow++;
    task
      .run()
      .catch(() => {})
      .finally(() => {
        activeLow--;
        pumpQueues();
      });
  }
}

function enqueueNetworkFetch<T>(priority: "high" | "low", fn: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const task: QueueTask = {
      priority,
      run: async () => {
        try {
          resolve(await fn());
        } catch (err) {
          reject(err);
        }
      },
    };
    if (priority === "high") highQueue.push(task);
    else lowQueue.push(task);
    pumpQueues();
  });
}

/* ── Client-Side WebP Resizer (Used on Upload & Legacy Fallback Compression) ── */

/**
 * Resizes an image File/Blob onto an aspect-preserved transparent canvas and encodes to WebP.
 * Preserves vehicle proportions (`object-fit: contain`) and PNG transparency with zero distortion.
 */
export async function compressImageToWebp(
  source: Blob,
  maxWidth: number,
  maxHeight: number,
  quality = 0.82,
): Promise<Blob | null> {
  if (typeof window === "undefined" || typeof document === "undefined") return null;
  try {
    const bitmap =
      typeof createImageBitmap === "function"
        ? await createImageBitmap(source)
        : await new Promise<HTMLImageElement>((resolve, reject) => {
            const img = new Image();
            const url = URL.createObjectURL(source);
            img.onload = () => {
              URL.revokeObjectURL(url);
              resolve(img);
            };
            img.onerror = (e) => {
              URL.revokeObjectURL(url);
              reject(e);
            };
            img.src = url;
          });

    const srcW = "width" in bitmap ? bitmap.width : 0;
    const srcH = "height" in bitmap ? bitmap.height : 0;
    if (!srcW || !srcH) return null;

    const scale = Math.min(1, maxWidth / srcW, maxHeight / srcH);
    const outW = Math.max(1, Math.round(srcW * scale));
    const outH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.clearRect(0, 0, outW, outH);
    ctx.drawImage(bitmap as CanvasImageSource, 0, 0, outW, outH);
    if ("close" in bitmap && typeof bitmap.close === "function") bitmap.close();

    const webp = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/webp", quality),
    );
    return webp;
  } catch {
    return null;
  }
}

/* ── Primary Loader: Load + Persist Product Image by Storage Path ─────────── */

export async function loadProductImage(
  path: string,
  variant: ProductImageVariant = "thumb",
  priority: "high" | "low" = "high",
): Promise<string | null> {
  if (!path) return null;

  // 1. Instant synchronous memory hit
  const memHit = memoryUrls.get(cacheEntryKey(path, variant));
  if (memHit) return memHit;

  // Deduplicate concurrent calls for the same (path, variant)
  const inflightKey = cacheEntryKey(path, variant);
  const existing = inflightLoads.get(inflightKey);
  if (existing) return existing;

  const p = (async (): Promise<string | null> => {
    // 2. Persistent Browser Cache API hit (zero network — survives browser refresh!)
    const diskBlob = await readCacheApiBlob(path, variant);
    if (diskBlob && diskBlob.size > 0) {
      return storeMemoryBlob(path, variant, diskBlob);
    }

    // 3. Network fetch (concurrency limited + prefers pre-generated __thumbs / __medium WebP!)
    return enqueueNetworkFetch(priority, async () => {
      // Re-check cache in case another task hydrated it while queued
      const lateMem = memoryUrls.get(inflightKey);
      if (lateMem) return lateMem;

      const targetPath = derivativeStoragePath(path, variant);
      const tryDerivative = variant !== "original" && !missingDerivativePaths.has(targetPath);

      const pathsToSign = tryDerivative ? [targetPath, path] : [path];
      const signed = await ensureSignedStorageUrls(pathsToSign);

      // 3a. Try pre-generated WebP thumbnail / medium derivative first (10–30 KB!)
      if (tryDerivative && signed[targetPath]) {
        try {
          const resp = await fetch(signed[targetPath], { mode: "cors", credentials: "omit" });
          if (resp.ok) {
            const blob = await resp.blob();
            if (blob.size > 0) {
              await writeCacheApiBlob(path, variant, blob);
              return storeMemoryBlob(path, variant, blob);
            }
          } else if (resp.status === 400 || resp.status === 404) {
            missingDerivativePaths.add(targetPath);
          }
        } catch {
          // Fall through to original
        }
      }

      // 3b. Fallback: fetch original image, persist it, and generate & persist compressed WebP thumbnail locally!
      const origUrl = signed[path] ?? (/^https?:\/\//i.test(path) ? path : null);
      if (!origUrl) return null;

      try {
        const resp = await fetch(origUrl, { mode: "cors", credentials: "omit" });
        if (!resp.ok) return null;
        const origBlob = await resp.blob();
        if (!origBlob.size) return null;

        if (variant === "original") {
          await writeCacheApiBlob(path, "original", origBlob);
          return storeMemoryBlob(path, "original", origBlob);
        }

        // Downscale original into lightweight WebP thumb/medium in browser and cache on disk
        const maxW = variant === "thumb" ? THUMB_WIDTH : MEDIUM_WIDTH;
        const maxH = variant === "thumb" ? THUMB_HEIGHT : MEDIUM_HEIGHT;
        const compressed = await compressImageToWebp(
          origBlob,
          maxW,
          maxH,
          variant === "thumb" ? 0.8 : 0.84,
        );
        const toCache = compressed && compressed.size < origBlob.size ? compressed : origBlob;
        await writeCacheApiBlob(path, variant, toCache);
        return storeMemoryBlob(path, variant, toCache);
      } catch {
        return null;
      }
    });
  })();

  inflightLoads.set(inflightKey, p);
  try {
    return await p;
  } finally {
    inflightLoads.delete(inflightKey);
  }
}

/* ── Upload Helper: Generates Original + 160x120 Thumb + 640x480 Medium ──── */

export async function uploadOptimizedProductPhoto(opts: {
  workspaceId: string;
  file: File;
  previousPath?: string | null;
}): Promise<{ path: string; thumbBytes: number | null; mediumBytes: number | null }> {
  const ext = opts.file.name.split(".").pop()?.toLowerCase() || "webp";
  const stem = crypto.randomUUID();
  const originalPath = `${opts.workspaceId}/${stem}.${ext}`;
  const thumbPath = derivativeStoragePath(originalPath, "thumb");
  const mediumPath = derivativeStoragePath(originalPath, "medium");

  // Generate lightweight WebP thumbnail + medium preview before uploading
  const [thumbBlob, mediumBlob] = await Promise.all([
    compressImageToWebp(opts.file, THUMB_WIDTH, THUMB_HEIGHT, 0.8),
    compressImageToWebp(opts.file, MEDIUM_WIDTH, MEDIUM_HEIGHT, 0.84),
  ]);

  // 1. Upload original with 1-year immutable cacheControl
  const origRes = await uploadStorageFile({
    bucket: "product-photos",
    path: originalPath,
    file: opts.file,
    cacheControl: IMMUTABLE_CACHE_CONTROL,
    upsert: false,
    contentType: opts.file.type || "image/webp",
  });
  if (!origRes.ok) {
    throw new Error(origRes.error?.message ?? "Photo upload failed");
  }

  // 2. Upload derivative WebP files in parallel (non-blocking fallback if either fails)
  await Promise.all([
    thumbBlob
      ? uploadStorageFile({
          bucket: "product-photos",
          path: thumbPath,
          file: thumbBlob,
          cacheControl: IMMUTABLE_CACHE_CONTROL,
          upsert: true,
          contentType: "image/webp",
        })
      : Promise.resolve(),
    mediumBlob
      ? uploadStorageFile({
          bucket: "product-photos",
          path: mediumPath,
          file: mediumBlob,
          cacheControl: IMMUTABLE_CACHE_CONTROL,
          upsert: true,
          contentType: "image/webp",
        })
      : Promise.resolve(),
  ]);

  // 3. Prime local cache immediately with the uploaded blobs so UI shows new image in 0ms!
  if (thumbBlob) {
    await writeCacheApiBlob(originalPath, "thumb", thumbBlob);
    storeMemoryBlob(originalPath, "thumb", thumbBlob);
  }
  if (mediumBlob) {
    await writeCacheApiBlob(originalPath, "medium", mediumBlob);
    storeMemoryBlob(originalPath, "medium", mediumBlob);
  }
  await writeCacheApiBlob(originalPath, "original", opts.file);
  storeMemoryBlob(originalPath, "original", opts.file);

  // 4. Surgically invalidate ONLY the replaced photo path (all other 191 products stay cached!)
  if (opts.previousPath && opts.previousPath !== originalPath) {
    await invalidateSingleProductImage(opts.previousPath);
  }

  return {
    path: originalPath,
    thumbBytes: thumbBlob?.size ?? null,
    mediumBytes: mediumBlob?.size ?? null,
  };
}

/* ── Preloading & Surgical / Logout Cache Invalidation ────────────────────── */

/** Preloads a list of product thumbnails at low priority without blocking dashboard rendering. */
export async function preloadProductThumbnails(
  paths: readonly string[],
  limit = 30,
): Promise<void> {
  const unique = Array.from(new Set(paths.filter(Boolean))).slice(0, limit);
  if (!unique.length) return;
  // Filter out paths already in RAM
  const toWarm = unique.filter((p) => !getCachedProductImageSync(p, "thumb"));
  if (!toWarm.length) return;
  // Pre-sign in one batch so network queue runs smoothly
  const derivs = toWarm
    .map((p) => derivativeStoragePath(p, "thumb"))
    .filter((d) => !missingDerivativePaths.has(d));
  await ensureSignedStorageUrls([...derivs, ...toWarm]);
  await Promise.allSettled(toWarm.map((p) => loadProductImage(p, "thumb", "low")));
}

/** Surgically invalidates ONLY the affected product image path across RAM, signed URL pool, and Cache API. */
export async function invalidateSingleProductImage(path: string): Promise<void> {
  if (!path) return;
  const variants: ProductImageVariant[] = ["thumb", "medium", "original"];
  for (const v of variants) {
    const k = cacheEntryKey(path, v);
    const url = memoryUrls.get(k);
    if (url && url.startsWith("blob:")) URL.revokeObjectURL(url);
    memoryUrls.delete(k);
    const dp = derivativeStoragePath(path, v);
    signedUrlPool.delete(dp);
    missingDerivativePaths.delete(dp);
  }
  signedUrlPool.delete(path);

  const cache = await openImageCache();
  if (!cache) return;
  await Promise.allSettled(
    variants.map((v) => cache.delete(syntheticCacheUrl(path, v))),
  );
}

/** Clears ALL cached product images (MUST be called on logout / user switch to protect private bucket files). */
export async function clearAllProductImageCaches(): Promise<void> {
  for (const url of memoryUrls.values()) {
    if (url.startsWith("blob:")) URL.revokeObjectURL(url);
  }
  memoryUrls.clear();
  inflightLoads.clear();
  signedUrlPool.clear();
  missingDerivativePaths.clear();
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      await window.caches.delete(IMAGE_CACHE_NAME);
    } catch {
      // Ignore
    }
  }
}
