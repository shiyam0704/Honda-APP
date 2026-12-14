/**
 * Smart Honda — Reusable Bulk Product Image Standardization & Upload Script
 *
 * Default mode is DRY-RUN (zero database or storage writes).
 * Pass --execute only after reviewing the CSV matching report and visual contact sheet.
 *
 * Usage:
 *   node scripts/bulk-upload-product-images.mjs --workspace honda --source "<path-to-images>"
 *   node scripts/bulk-upload-product-images.mjs --workspace honda --source "<path-to-images>" --execute
 *   node scripts/bulk-upload-product-images.mjs --rollback "processed-bike-images/rollback-manifest-<ts>.json"
 *
 * Options:
 *   --workspace <slug>       Workspace slug (default: honda). Resolved dynamically; never hardcoded.
 *   --source <dir>           Source directory of bike images (recursively scanned, originals untouched).
 *   --output <dir>           Output directory for standardized WEBP images & reports (default: ./processed-bike-images).
 *   --execute                Perform actual Supabase Storage uploads and product photo_url updates.
 *   --replace-existing       Allow replacing products that already have a photo_url (default: skip existing).
 *   --exclude <file1,file2>  Comma-separated filenames to exclude from upload.
 *   --only <file1,file2>     Comma-separated filenames to include exclusively.
 *   --batch-size <n>         Concurrent upload batch size (default: 4).
 *   --retries <n>            Retry attempts for transient storage/DB errors (default: 3).
 *   --rollback <manifest>    Restore previous photo_url values and delete newly uploaded storage files.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createClient } from "@supabase/supabase-js";

const STORAGE_BUCKET = "product-photos";
const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // Matches products.details.tsx MAX_PHOTO_BYTES
const CANVAS_W = 1200;
const CANVAS_H = 900;
const TARGET_VEHICLE_WIDTH = Math.round(CANVAS_W * 0.875); // 1050px (87.5% of 1200px, within 85-90%)
const MAX_VEHICLE_HEIGHT = 760; // Leaves >= 75px top margin and 65px bottom baseline margin
const WHEEL_BASELINE_Y = 835; // Consistent ground baseline for every bike
const TARGET_MAX_KB = 250;
const IMAGE_EXT_RE = /\.(png|webp|jpe?g)$/i;

function parseArgs(argv) {
  const args = {
    workspace: "honda",
    source: "",
    output: path.resolve(process.cwd(), "processed-bike-images"),
    execute: false,
    replaceExisting: false,
    exclude: new Set(),
    only: new Set(),
    batchSize: 4,
    retries: 3,
    rollback: "",
    skipProcess: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--workspace" && argv[i + 1]) args.workspace = argv[++i];
    else if (a === "--source" && argv[i + 1]) args.source = path.resolve(argv[++i]);
    else if (a === "--output" && argv[i + 1]) args.output = path.resolve(argv[++i]);
    else if (a === "--execute") args.execute = true;
    else if (a === "--dry-run") args.execute = false;
    else if (a === "--replace-existing") args.replaceExisting = true;
    else if (a === "--skip-process") args.skipProcess = true;
    else if (a === "--batch-size" && argv[i + 1]) args.batchSize = Math.max(1, Number(argv[++i]) || 4);
    else if (a === "--retries" && argv[i + 1]) args.retries = Math.max(1, Number(argv[++i]) || 3);
    else if (a === "--rollback" && argv[i + 1]) args.rollback = path.resolve(argv[++i]);
    else if (a === "--exclude" && argv[i + 1]) {
      for (const item of argv[++i].split(",").map((s) => s.trim()).filter(Boolean)) args.exclude.add(item.toLowerCase());
    } else if (a === "--only" && argv[i + 1]) {
      for (const item of argv[++i].split(",").map((s) => s.trim()).filter(Boolean)) args.only.add(item.toLowerCase());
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
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || dotEnv.SUPABASE_URL || dotEnv.VITE_SUPABASE_URL || "").trim();
  const key = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    dotEnv.SUPABASE_SECRET_KEY ||
    dotEnv.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY in environment or .env.");
  }
  return createClient(url, key, {
    global: { fetch: createSupabaseFetch(key) },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

function walkImages(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkImages(full));
    else if (IMAGE_EXT_RE.test(entry.name) && !entry.name.startsWith("~$")) results.push(full);
  }
  return results.sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
}

/**
 * Strict normalization preserving meaningful differentiators (350 vs 350C, Chrome vs DLX,
 * RS DLX vs RS STD, OBD2B, E CLUTCH vs STD, colour suffixes like A / 2).
 */
function normalizeStrict(s) {
  return String(s ?? "")
    .replace(/\u00A0/g, " ")
    .trim()
    .toLowerCase()
    .replace(/\s*[-–—]\s*/g, " - ")
    .replace(/\s+/g, " ");
}

function normalizeCompactToken(s) {
  return String(s ?? "")
    .replace(/\u00A0/g, " ")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function stripExt(fileName) {
  return fileName.replace(IMAGE_EXT_RE, "").trim();
}

/**
 * Matches a bike image filename to a workspace product strictly:
 * 1. Exact product name match (trimmed, case-preserving then case-insensitive)
 * 2. Exact model + variant + colour combination parsed from "<variant/model> - <colour>"
 * 3. Normalized product name match (spacing/hyphens/case normalized, NEVER dropping meaningful suffixes)
 */
function matchImageToProducts(fileName, enrichedProducts) {
  const stem = stripExt(fileName);
  const stemLower = stem.toLowerCase();

  // Priority 1a: Exact product name (case-sensitive)
  const exactCase = enrichedProducts.filter((p) => p.name.trim() === stem);
  if (exactCase.length === 1) {
    return { status: "matched", confidence: "HIGH (Exact product name)", product: exactCase[0], candidates: exactCase };
  }
  if (exactCase.length > 1) {
    return { status: "ambiguous", confidence: "AMBIGUOUS (Multiple exact names)", product: null, candidates: exactCase };
  }

  // Priority 1b: Exact product name (case-insensitive)
  const exactInsensitive = enrichedProducts.filter((p) => p.name.trim().toLowerCase() === stemLower);
  if (exactInsensitive.length === 1) {
    return { status: "matched", confidence: "HIGH (Exact product name)", product: exactInsensitive[0], candidates: exactInsensitive };
  }
  if (exactInsensitive.length > 1) {
    return { status: "ambiguous", confidence: "AMBIGUOUS (Multiple case-insensitive names)", product: null, candidates: exactInsensitive };
  }

  // Priority 2: Exact variant/model + colour combination
  const dashIdx = stem.indexOf(" - ");
  if (dashIdx > 0) {
    const leftRaw = stem.slice(0, dashIdx).trim();
    const rightRaw = stem.slice(dashIdx + 3).trim();
    const leftNorm = normalizeCompactToken(leftRaw);
    const rightNorm = normalizeCompactToken(rightRaw);

    const exactMvc = enrichedProducts.filter((p) => {
      const colourMatch = p.colourName && normalizeCompactToken(p.colourName) === rightNorm;
      if (!colourMatch) return false;
      const variantMatch = p.variantName && normalizeCompactToken(p.variantName) === leftNorm;
      const modelVariantMatch =
        p.modelName &&
        p.variantName &&
        normalizeCompactToken(`${p.modelName} ${p.variantName}`) === leftNorm;
      const modelOnlyMatch = !p.variantName && p.modelName && normalizeCompactToken(p.modelName) === leftNorm;
      return Boolean(variantMatch || modelVariantMatch || modelOnlyMatch);
    });
    if (exactMvc.length === 1) {
      return { status: "matched", confidence: "HIGH (Exact model/variant + colour)", product: exactMvc[0], candidates: exactMvc };
    }
    if (exactMvc.length > 1) {
      return { status: "ambiguous", confidence: "AMBIGUOUS (Multiple model/variant + colour)", product: null, candidates: exactMvc };
    }
  }

  // Priority 3: Normalized product name (spacing/hyphen/case normalized, all suffixes preserved)
  const stemNorm = normalizeStrict(stem);
  const normMatches = enrichedProducts.filter((p) => normalizeStrict(p.name) === stemNorm);
  if (normMatches.length === 1) {
    return { status: "matched", confidence: "MEDIUM-HIGH (Normalized product name)", product: normMatches[0], candidates: normMatches };
  }
  if (normMatches.length > 1) {
    return { status: "ambiguous", confidence: "AMBIGUOUS (Multiple normalized names)", product: null, candidates: normMatches };
  }

  return { status: "unmatched", confidence: "NONE", product: null, candidates: [] };
}

/**
 * Inspects actual RGBA pixel transparency, detects non-transparent/dark/white backgrounds,
 * computes exact foreground bbox without cropping any bike parts, and standardizes to
 * 1200x900 transparent WEBP (87.5% width, consistent wheel baseline y=835, 100-250 KB target).
 */
async function validateAndStandardizeImage(srcPath, outWebpPath) {
  const srcStat = fs.statSync(srcPath);
  const meta = await sharp(srcPath).metadata();
  const { data, info } = await sharp(srcPath).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const totalPixels = width * height;

  let transparentPixels = 0;
  let semiTransparentPixels = 0;
  let borderPixels = 0;
  let borderTransparent = 0;
  let borderDarkOpaque = 0;
  let borderWhiteOpaque = 0;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      const isBorder = x < 4 || x >= width - 4 || y < 4 || y >= height - 4;

      if (a < 16) transparentPixels++;
      else if (a < 240) semiTransparentPixels++;

      // Conservative foreground alpha threshold (>= 16) ensures mirrors, spokes, and edges are never cropped
      if (a >= 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }

      if (isBorder) {
        borderPixels++;
        if (a < 16) borderTransparent++;
        else {
          if (r < 25 && g < 25 && b < 25) borderDarkOpaque++;
          if (r > 235 && g > 235 && b > 235) borderWhiteOpaque++;
        }
      }
    }
  }

  const transparentPct = Math.round((transparentPixels / totalPixels) * 1000) / 10;
  const semiTransparentPct = Math.round((semiTransparentPixels / totalPixels) * 1000) / 10;
  const borderTransparentPct = Math.round((borderTransparent / borderPixels) * 1000) / 10;
  const borderDarkOpaquePct = Math.round((borderDarkOpaque / borderPixels) * 1000) / 10;
  const borderWhiteOpaquePct = Math.round((borderWhiteOpaque / borderPixels) * 1000) / 10;

  const issues = [];
  const warnings = [];

  if (!meta.hasAlpha) {
    issues.push("No alpha channel (opaque background)");
  }
  if (transparentPct < 15) {
    issues.push(`Insufficient transparent background (${transparentPct}% transparent)`);
  }
  if (borderDarkOpaquePct > 5) {
    issues.push(`Opaque black/dark border detected (${borderDarkOpaquePct}%)`);
  }
  if (borderWhiteOpaquePct > 5) {
    issues.push(`Opaque white border detected (${borderWhiteOpaquePct}%)`);
  }
  if (borderTransparentPct < 90) {
    issues.push(`Background border not cleanly transparent (${borderTransparentPct}%)`);
  }
  if (maxX < minX || maxY < minY) {
    issues.push("Empty/fully transparent image");
  }
  if (semiTransparentPct > 12) {
    warnings.push(`Elevated semi-transparent pixels (${semiTransparentPct}%) — verify no floor shadow or halo`);
  }

  if (issues.length > 0) {
    return {
      valid: false,
      status: "INVALID",
      notes: issues.join("; "),
      srcDims: `${width}x${height}`,
      srcSizeKB: Math.round((srcStat.size / 1024) * 10) / 10,
      processedDims: "",
      processedSizeKB: 0,
      transparentPct,
      borderTransparentPct,
      semiTransparentPct,
      sha256: "",
    };
  }

  // Extract tight foreground bbox with 2px safety bleed (clamped inside image bounds) so zero edge pixels are clipped
  const pad = 2;
  const cropLeft = Math.max(0, minX - pad);
  const cropTop = Math.max(0, minY - pad);
  const cropRight = Math.min(width - 1, maxX + pad);
  const cropBottom = Math.min(height - 1, maxY + pad);
  const cropW = cropRight - cropLeft + 1;
  const cropH = cropBottom - cropTop + 1;

  // Compute proportional target dimensions: aim for 87.5% width (1050px), capped at MAX_VEHICLE_HEIGHT (760px)
  const scaleW = TARGET_VEHICLE_WIDTH / cropW;
  const scaleH = MAX_VEHICLE_HEIGHT / cropH;
  const scale = Math.min(scaleW, scaleH);
  const resizedW = Math.max(1, Math.round(cropW * scale));
  const resizedH = Math.max(1, Math.round(cropH * scale));
  const widthPct = Math.round((resizedW / CANVAS_W) * 1000) / 10;

  const resizedBikeBuf = await sharp(srcPath)
    .ensureAlpha()
    .extract({ left: cropLeft, top: cropTop, width: cropW, height: cropH })
    .resize({ width: resizedW, height: resizedH, fit: "fill", kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();

  // Horizontal center + consistent wheel baseline (WHEEL_BASELINE_Y = 835)
  const pasteLeft = Math.round((CANVAS_W - resizedW) / 2);
  const pasteTop = Math.max(20, WHEEL_BASELINE_Y - resizedH);

  const compositedPng = await sharp({
    create: {
      width: CANVAS_W,
      height: CANVAS_H,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: resizedBikeBuf, left: pasteLeft, top: pasteTop }])
    .png()
    .toBuffer();

  // Adaptive WEBP quality targeting 100-250 KB without noticeable quality loss
  let finalBuf = null;
  let chosenQuality = 88;
  for (const q of [88, 84, 80, 76, 72]) {
    const candidate = await sharp(compositedPng)
      .webp({ quality: q, alphaQuality: 95, effort: 6 })
      .toBuffer();
    finalBuf = candidate;
    chosenQuality = q;
    if (candidate.length <= TARGET_MAX_KB * 1024) break;
  }

  if (finalBuf.length > MAX_PHOTO_BYTES) {
    return {
      valid: false,
      status: "INVALID",
      notes: `Processed WEBP exceeds app 5 MB limit (${Math.round(finalBuf.length / 1024)} KB)`,
      srcDims: `${width}x${height}`,
      srcSizeKB: Math.round((srcStat.size / 1024) * 10) / 10,
      processedDims: `${CANVAS_W}x${CANVAS_H}`,
      processedSizeKB: Math.round((finalBuf.length / 1024) * 10) / 10,
      transparentPct,
      borderTransparentPct,
      semiTransparentPct,
      sha256: "",
    };
  }

  fs.mkdirSync(path.dirname(outWebpPath), { recursive: true });
  fs.writeFileSync(outWebpPath, finalBuf);

  // Re-verify output metadata & transparency
  const outMeta = await sharp(finalBuf).metadata();
  if (outMeta.width !== CANVAS_W || outMeta.height !== CANVAS_H || outMeta.format !== "webp" || !outMeta.hasAlpha) {
    throw new Error(`Processed WEBP failed post-check for ${path.basename(srcPath)}`);
  }

  const sizeKB = Math.round((finalBuf.length / 1024) * 10) / 10;
  const sha256 = crypto.createHash("sha256").update(finalBuf).digest("hex");
  const noteParts = [
    `Transparent RGBA (${transparentPct}% transparent, border ${borderTransparentPct}%)`,
    `Vehicle ${widthPct}% width (${resizedW}x${resizedH}), baseline y=${pasteTop + resizedH}`,
    `WEBP q=${chosenQuality} (${sizeKB} KB)`,
    ...warnings,
  ];

  return {
    valid: true,
    status: warnings.length > 0 ? "WARN" : "VALID",
    notes: noteParts.join(" | "),
    srcDims: `${width}x${height}`,
    srcSizeKB: Math.round((srcStat.size / 1024) * 10) / 10,
    processedDims: `${CANVAS_W}x${CANVAS_H}`,
    processedSizeKB: sizeKB,
    transparentPct,
    borderTransparentPct,
    semiTransparentPct,
    sha256,
  };
}

function escapeXml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Generates a high-resolution visual contact sheet (3 columns) of all processed images
 * over a neutral checkerboard background so transparency, orientation, logos, colours,
 * and baseline alignment can be visually verified before upload.
 */
async function generateContactSheet(entries, outPath) {
  const cols = 3;
  const rows = Math.max(1, Math.ceil(entries.length / cols));
  const tileW = 460;
  const imgW = 420;
  const imgH = 315; // exact 4:3
  const labelH = 74;
  const pad = 20;
  const headerH = 56;
  const tileH = imgH + labelH;
  const sheetW = pad + cols * (tileW + pad);
  const sheetH = headerH + pad + rows * (tileH + pad);

  // Build SVG background with checkerboard boxes + labels + wheel baseline guide line
  const svgParts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${sheetW}" height="${sheetH}">`,
    `<defs>`,
    `  <pattern id="checker" width="16" height="16" patternUnits="userSpaceOnUse">`,
    `    <rect width="16" height="16" fill="#2a2f3a"/>`,
    `    <rect width="8" height="8" fill="#343a47"/>`,
    `    <rect x="8" y="8" width="8" height="8" fill="#343a47"/>`,
    `  </pattern>`,
    `</defs>`,
    `<rect width="100%" height="100%" fill="#11151d"/>`,
    `<text x="${pad}" y="36" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#f8fafc">Smart Honda — Processed Bike Images Contact Sheet (${entries.length} images · 1200x900 4:3 Transparent WEBP)</text>`,
  ];

  const composites = [];
  for (let idx = 0; idx < entries.length; idx++) {
    const e = entries[idx];
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = pad + col * (tileW + pad);
    const y = headerH + pad + row * (tileH + pad);
    const imgX = x + Math.round((tileW - imgW) / 2);
    const imgY = y + 8;

    const badgeColor =
      e.matchStatus === "matched" && e.validation.valid
        ? "#10b981"
        : e.matchStatus === "ambiguous"
          ? "#f59e0b"
          : "#ef4444";

    svgParts.push(
      `<rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="12" fill="#1a202c" stroke="#2d3748" stroke-width="1.5"/>`,
      `<rect x="${imgX}" y="${imgY}" width="${imgW}" height="${imgH}" rx="6" fill="url(#checker)"/>`,
      // Subtle baseline guide line at y = 835/900 * imgH
      `<line x1="${imgX}" y1="${imgY + Math.round((WHEEL_BASELINE_Y / CANVAS_H) * imgH)}" x2="${imgX + imgW}" y2="${imgY + Math.round((WHEEL_BASELINE_Y / CANVAS_H) * imgH)}" stroke="#64748b" stroke-opacity="0.45" stroke-dasharray="4 4"/>`,
      `<circle cx="${x + 18}" cy="${imgY + imgH + 22}" r="5" fill="${badgeColor}"/>`,
      `<text x="${x + 30}" y="${imgY + imgH + 26}" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#f1f5f9">#${idx + 1} ${escapeXml(e.matchedProductName || "(UNMATCHED)")}</text>`,
      `<text x="${x + 16}" y="${imgY + imgH + 45}" font-family="Consolas, monospace" font-size="11" fill="#94a3b8">${escapeXml(e.originalFileName)}</text>`,
      `<text x="${x + 16}" y="${imgY + imgH + 62}" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#cbd5e1">SKU: ${escapeXml(e.productCode || "—")} · ${escapeXml(e.validation.processedSizeKB)} KB · ${escapeXml(e.validation.status)}</text>`,
    );

    if (e.processedFile && fs.existsSync(e.processedFile)) {
      const thumb = await sharp(e.processedFile)
        .resize({ width: imgW, height: imgH, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      composites.push({ input: thumb, left: imgX, top: imgY });
    }
  }

  svgParts.push(`</svg>`);
  const basePng = await sharp(Buffer.from(svgParts.join("\n"))).png().toBuffer();
  await sharp(basePng).composite(composites).png({ compressionLevel: 8 }).toFile(outPath);
}

function csvEscape(v) {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function writeMatchingReportCsv(rows, csvPath) {
  const headers = [
    "Original Filename",
    "Matched Product Name",
    "Product ID",
    "Product Code",
    "Model",
    "Variant",
    "Colour",
    "Company Workspace",
    "Existing Photo Status",
    "Image Validation Status",
    "Match Confidence",
    "Proposed Action",
    "Source Dimensions",
    "Processed Dimensions",
    "Processed Size KB",
    "Validation Notes",
    "Processed File",
  ];
  const lines = [headers.map(csvEscape).join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.originalFileName,
        r.matchedProductName,
        r.productId,
        r.productCode,
        r.modelName,
        r.variantName,
        r.colourName,
        r.workspaceSlug,
        r.existingPhotoStatus,
        r.validation.status,
        r.matchConfidence,
        r.proposedAction,
        r.validation.srcDims,
        r.validation.processedDims,
        r.validation.processedSizeKB,
        r.validation.notes,
        r.processedFile,
      ]
        .map(csvEscape)
        .join(","),
    );
  }
  fs.writeFileSync(csvPath, lines.join("\r\n"), "utf8");
}

async function withRetry(fn, retries) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }
  throw lastErr;
}

async function runRollback(manifestPath) {
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Rollback manifest not found: ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const admin = createAdminSupabase();
  const wsId = manifest.workspaceId;
  const restored = [];
  const removedPaths = [];
  const errors = [];

  for (const entry of manifest.entries ?? []) {
    if (entry.status !== "uploaded") continue;
    try {
      const { error: dbErr } = await admin
        .from("products")
        .update({ photo_url: entry.previousPhotoUrl ?? null })
        .eq("id", entry.productId)
        .eq("workspace_id", wsId);
      if (dbErr) throw new Error(dbErr.message);
      restored.push(entry.productCode);

      if (entry.uploadedPath && entry.uploadedPath !== entry.previousPhotoUrl) {
        const { error: rmErr } = await admin.storage.from(STORAGE_BUCKET).remove([entry.uploadedPath]);
        if (rmErr) errors.push({ sku: entry.productCode, error: `DB restored, storage remove failed: ${rmErr.message}` });
        else removedPaths.push(entry.uploadedPath);
      }
    } catch (err) {
      errors.push({ sku: entry.productCode, error: err instanceof Error ? err.message : String(err) });
    }
  }

  console.log(
    JSON.stringify(
      {
        mode: "rollback",
        workspaceSlug: manifest.workspaceSlug,
        restoredCount: restored.length,
        removedStorageObjects: removedPaths.length,
        errors,
      },
      null,
      2,
    ),
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.rollback) {
    await runRollback(args.rollback);
    return;
  }
  if (!args.source) {
    throw new Error("Provide --source <directory-containing-bike-images>.");
  }

  const admin = createAdminSupabase();

  // 1. Resolve workspace dynamically by slug (never hardcode workspace IDs)
  const { data: workspace, error: wsErr } = await admin
    .from("workspaces")
    .select("id, slug, name, is_active")
    .ilike("slug", args.workspace)
    .maybeSingle();
  if (wsErr || !workspace) {
    throw new Error(`Workspace "${args.workspace}" not found: ${wsErr?.message ?? "no matching slug"}`);
  }

  // 2. Fetch workspace-scoped product catalog and masters
  const [prodRes, modRes, varRes, colRes] = await Promise.all([
    admin
      .from("products")
      .select("id, workspace_id, sku, name, category_id, vehicle_model_id, vehicle_variant_id, colour_group_id, colour_id, photo_url, active")
      .eq("workspace_id", workspace.id)
      .order("name", { ascending: true }),
    admin.from("vehicle_models").select("id, name").eq("workspace_id", workspace.id),
    admin.from("vehicle_variants").select("id, name, vehicle_model_id").eq("workspace_id", workspace.id),
    admin.from("colours").select("id, name, colour_group_id").eq("workspace_id", workspace.id),
  ]);
  for (const [label, r] of [["products", prodRes], ["vehicle_models", modRes], ["vehicle_variants", varRes], ["colours", colRes]]) {
    if (r.error) throw new Error(`Failed to fetch ${label}: ${r.error.message}`);
  }

  const modelById = new Map((modRes.data ?? []).map((m) => [m.id, m.name]));
  const variantById = new Map((varRes.data ?? []).map((v) => [v.id, v.name]));
  const colourById = new Map((colRes.data ?? []).map((c) => [c.id, c.name]));

  const enrichedProducts = (prodRes.data ?? []).map((p) => ({
    ...p,
    modelName: p.vehicle_model_id ? modelById.get(p.vehicle_model_id) ?? "" : "",
    variantName: p.vehicle_variant_id ? variantById.get(p.vehicle_variant_id) ?? "" : "",
    colourName: p.colour_id ? colourById.get(p.colour_id) ?? "" : "",
  }));

  // 3. Recursively scan source images
  const sourceFiles = walkImages(args.source);
  if (sourceFiles.length === 0) {
    throw new Error(`No PNG/WEBP/JPG images found under ${args.source}`);
  }

  fs.mkdirSync(args.output, { recursive: true });
  const reportRows = [];
  const usedProductIds = new Set();

  for (const srcPath of sourceFiles) {
    const originalFileName = path.basename(srcPath);
    const stem = stripExt(originalFileName);
    const outWebpPath = path.join(args.output, `${stem}.webp`);

    const match = matchImageToProducts(originalFileName, enrichedProducts);
    const validation = await validateAndStandardizeImage(srcPath, outWebpPath);

    let matchStatus = match.status;
    let matchConfidence = match.confidence;
    let product = match.product;

    if (product && usedProductIds.has(product.id)) {
      matchStatus = "ambiguous";
      matchConfidence = "AMBIGUOUS (Duplicate image targeting same product)";
      product = null;
    } else if (product) {
      usedProductIds.add(product.id);
    }

    const existingPhotoStatus = !product
      ? "N/A"
      : product.photo_url
        ? `HAS_PHOTO (${product.photo_url})`
        : "NONE";

    const isExcluded =
      args.exclude.has(originalFileName.toLowerCase()) ||
      (args.only.size > 0 && !args.only.has(originalFileName.toLowerCase()));

    let proposedAction = "UPLOAD";
    if (isExcluded) proposedAction = "SKIP_EXCLUDED";
    else if (matchStatus === "unmatched") proposedAction = "SKIP_UNMATCHED";
    else if (matchStatus === "ambiguous") proposedAction = "MANUAL_APPROVAL_REQUIRED";
    else if (!validation.valid) proposedAction = "SKIP_INVALID_IMAGE";
    else if (product.photo_url && !args.replaceExisting) {
      const targetPath = `${workspace.id}/${product.id}-${validation.sha256.slice(0, 10)}.webp`;
      proposedAction = product.photo_url === targetPath ? "SKIP_ALREADY_UPLOADED" : "SKIP_EXISTING_PHOTO";
    } else if (product.photo_url && args.replaceExisting) {
      proposedAction = "REPLACE_PHOTO";
    }

    reportRows.push({
      originalFileName,
      srcPath,
      processedFile: validation.valid ? outWebpPath : "",
      matchStatus,
      matchConfidence,
      matchedProductName: product?.name ?? "",
      productId: product?.id ?? "",
      productCode: product?.sku ?? "",
      modelName: product?.modelName ?? "",
      variantName: product?.variantName ?? "",
      colourName: product?.colourName ?? "",
      workspaceSlug: workspace.slug,
      previousPhotoUrl: product?.photo_url ?? null,
      existingPhotoStatus,
      validation,
      proposedAction,
    });
  }

  // 4. Write matching report CSV + visual contact sheet + dry-run manifest
  const csvPath = path.join(args.output, "matching-report.csv");
  const contactSheetPath = path.join(args.output, "contact-sheet.png");
  const dryRunJsonPath = path.join(args.output, "dry-run-manifest.json");

  writeMatchingReportCsv(reportRows, csvPath);
  await generateContactSheet(reportRows, contactSheetPath);

  const summary = {
    mode: args.execute ? "execute" : "dry-run",
    workspace: { id: workspace.id, slug: workspace.slug, name: workspace.name },
    totalWorkspaceProducts: enrichedProducts.length,
    totalImagesScanned: reportRows.length,
    totalImagesValidated: reportRows.filter((r) => r.validation.valid).length,
    totalProductsMatched: reportRows.filter((r) => r.matchStatus === "matched").length,
    readyToUpload: reportRows.filter((r) => r.proposedAction === "UPLOAD" || r.proposedAction === "REPLACE_PHOTO").length,
    existingPhotosSkipped: reportRows.filter((r) => r.proposedAction === "SKIP_EXISTING_PHOTO" || r.proposedAction === "SKIP_ALREADY_UPLOADED").length,
    unmatchedImages: reportRows.filter((r) => r.matchStatus === "unmatched").length,
    ambiguousMatches: reportRows.filter((r) => r.matchStatus === "ambiguous").length,
    invalidImages: reportRows.filter((r) => !r.validation.valid).length,
    outputs: {
      processedDir: args.output,
      csvReport: csvPath,
      contactSheet: contactSheetPath,
      dryRunManifest: dryRunJsonPath,
    },
  };

  fs.writeFileSync(dryRunJsonPath, JSON.stringify({ summary, rows: reportRows }, null, 2), "utf8");

  if (!args.execute) {
    console.log(JSON.stringify({ summary, rows: reportRows.map((r) => ({
      file: r.originalFileName,
      matchedProduct: r.matchedProductName,
      sku: r.productCode,
      model: r.modelName,
      variant: r.variantName,
      colour: r.colourName,
      existingPhoto: r.existingPhotoStatus,
      validation: r.validation.status,
      processedKB: r.validation.processedSizeKB,
      confidence: r.matchConfidence,
      action: r.proposedAction,
    })) }, null, 2));
    return;
  }

  // 5. EXECUTE MODE (only after explicit user approval)
  const toProcess = reportRows.filter((r) => r.proposedAction === "UPLOAD" || r.proposedAction === "REPLACE_PHOTO");
  const manifestEntries = [];
  let uploadedCount = 0;
  let failedCount = 0;

  for (let i = 0; i < toProcess.length; i += args.batchSize) {
    const batch = toProcess.slice(i, i + args.batchSize);
    await Promise.all(
      batch.map(async (row) => {
        // Content-addressed path inside workspace folder satisfies storage RLS:
        // (storage.foldername(name))[1] = workspace_id::text
        const storagePath = `${workspace.id}/${row.productId}-${row.validation.sha256.slice(0, 10)}.webp`;
        const fileBuf = fs.readFileSync(row.processedFile);
        try {
          // Idempotent upload: upsert same content-addressed object
          await withRetry(async () => {
            const { error } = await admin.storage.from(STORAGE_BUCKET).upload(storagePath, fileBuf, {
              contentType: "image/webp",
              cacheControl: "3600",
              upsert: true,
            });
            if (error) throw new Error(error.message);
          }, args.retries);

          // Update ONLY photo_url on the exact workspace-scoped product record
          await withRetry(async () => {
            const { data, error } = await admin
              .from("products")
              .update({ photo_url: storagePath })
              .eq("id", row.productId)
              .eq("workspace_id", workspace.id)
              .select("id, photo_url")
              .single();
            if (error || !data?.photo_url) {
              throw new Error(error?.message ?? "Product photo_url update returned no row");
            }
          }, args.retries);

          uploadedCount++;
          manifestEntries.push({
            originalFileName: row.originalFileName,
            productId: row.productId,
            productCode: row.productCode,
            matchedProductName: row.matchedProductName,
            previousPhotoUrl: row.previousPhotoUrl,
            uploadedPath: storagePath,
            sizeKB: row.validation.processedSizeKB,
            status: "uploaded",
          });
        } catch (err) {
          failedCount++;
          manifestEntries.push({
            originalFileName: row.originalFileName,
            productId: row.productId,
            productCode: row.productCode,
            matchedProductName: row.matchedProductName,
            previousPhotoUrl: row.previousPhotoUrl,
            uploadedPath: storagePath,
            status: "failed",
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }),
    );
  }

  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const rollbackPath = path.join(args.output, `rollback-manifest-${ts}.json`);
  const rollbackManifest = {
    createdAt: new Date().toISOString(),
    bucket: STORAGE_BUCKET,
    workspaceId: workspace.id,
    workspaceSlug: workspace.slug,
    entries: manifestEntries,
  };
  fs.writeFileSync(rollbackPath, JSON.stringify(rollbackManifest, null, 2), "utf8");

  // Re-count remaining products without photos directly from Supabase
  const { count: withoutPhotosCount } = await admin
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspace.id)
    .is("photo_url", null);

  console.log(
    JSON.stringify(
      {
        ...summary,
        uploadedCount,
        failedCount,
        remainingProductsWithoutPhotos: withoutPhotosCount ?? null,
        rollbackManifest: rollbackPath,
        entries: manifestEntries,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error("Bulk image upload error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
