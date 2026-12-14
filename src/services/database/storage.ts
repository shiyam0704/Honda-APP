import { supabaseClient } from "./client";
import { errResult, okResult } from "./queryService";
import type { DbClient, ServiceResult } from "./types/database.types";

export type StorageBucket = "workspace-logos" | "product-photos";

export async function uploadStorageFile(opts: {
  bucket: StorageBucket;
  path: string;
  file: File | Blob | ArrayBuffer | Uint8Array;
  contentType?: string;
  cacheControl?: string;
  upsert?: boolean;
  client?: DbClient;
}): Promise<ServiceResult<{ path: string }>> {
  try {
    const db = opts.client ?? supabaseClient;
    const { data, error } = await db.storage.from(opts.bucket).upload(opts.path, opts.file, {
      contentType: opts.contentType,
      cacheControl: opts.cacheControl,
      upsert: opts.upsert,
    });
    if (error) return errResult<{ path: string }>(error);
    return okResult<{ path: string }>({ path: data?.path ?? opts.path });
  } catch (err) {
    return errResult<{ path: string }>(err);
  }
}

export async function downloadStorageFile(opts: {
  bucket: StorageBucket;
  path: string;
  client?: DbClient;
}): Promise<ServiceResult<Blob | null>> {
  try {
    const db = opts.client ?? supabaseClient;
    const { data, error } = await db.storage.from(opts.bucket).download(opts.path);
    if (error) return errResult<Blob | null>(error);
    return okResult<Blob | null>(data ?? null);
  } catch (err) {
    return errResult<Blob | null>(err);
  }
}

export async function createSignedStorageUrl(opts: {
  bucket: StorageBucket;
  path: string;
  expiresInSeconds?: number;
  client?: DbClient;
}): Promise<ServiceResult<string | null>> {
  try {
    const db = opts.client ?? supabaseClient;
    const { data, error } = await db.storage
      .from(opts.bucket)
      .createSignedUrl(opts.path, opts.expiresInSeconds ?? 3600);
    if (error) return errResult<string | null>(error);
    return okResult<string | null>(data?.signedUrl ?? null);
  } catch (err) {
    return errResult<string | null>(err);
  }
}

export async function createSignedStorageUrls(opts: {
  bucket: StorageBucket;
  paths: string[];
  expiresInSeconds?: number;
  client?: DbClient;
}): Promise<ServiceResult<{ path: string | null; signedUrl: string; error?: string | null }[]>> {
  const uniquePaths = Array.from(new Set(opts.paths.filter(Boolean)));
  if (!uniquePaths.length) return okResult([]);
  try {
    const db = opts.client ?? supabaseClient;
    const CHUNK = 80;
    const out: { path: string | null; signedUrl: string; error?: string | null }[] = [];
    for (let i = 0; i < uniquePaths.length; i += CHUNK) {
      const slice = uniquePaths.slice(i, i + CHUNK);
      const { data, error } = await db.storage
        .from(opts.bucket)
        .createSignedUrls(slice, opts.expiresInSeconds ?? 3600);
      if (error) return errResult(error);
      if (data) out.push(...data);
    }
    return okResult(out);
  } catch (err) {
    return errResult(err);
  }
}

export function getPublicStorageUrl(opts: {
  bucket: StorageBucket;
  path: string;
  client?: DbClient;
}): string {
  const db = opts.client ?? supabaseClient;
  const { data } = db.storage.from(opts.bucket).getPublicUrl(opts.path);
  return data.publicUrl;
}
