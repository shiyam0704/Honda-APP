import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createSignedStorageUrlsMock = vi.fn();
const uploadStorageFileMock = vi.fn();

vi.mock("@/services/database", () => ({
  createSignedStorageUrls: (...args: unknown[]) => createSignedStorageUrlsMock(...args),
  uploadStorageFile: (...args: unknown[]) => uploadStorageFileMock(...args),
}));

import {
  clearAllProductImageCaches,
  derivativeStoragePath,
  getBestCachedPreviewSync,
  getCachedProductImageSync,
  invalidateSingleProductImage,
  loadProductImage,
  preloadProductThumbnails,
} from "@/lib/product-image-cache";

class MemoryCacheStore {
  private map = new Map<string, Response>();
  async match(key: string): Promise<Response | undefined> {
    const hit = this.map.get(key);
    return hit ? hit.clone() : undefined;
  }
  async put(key: string, resp: Response): Promise<void> {
    this.map.set(key, resp.clone());
  }
  async delete(key: string): Promise<boolean> {
    return this.map.delete(key);
  }
  keysCount(): number {
    return this.map.size;
  }
}

describe("product-image-cache", () => {
  let cacheStores: Map<string, MemoryCacheStore>;
  let objectUrlSeq = 0;
  const revokedUrls: string[] = [];

  beforeEach(async () => {
    vi.clearAllMocks();
    cacheStores = new Map();
    objectUrlSeq = 0;
    revokedUrls.length = 0;

    // Mock window.caches + URL.createObjectURL / revokeObjectURL
    Object.defineProperty(globalThis, "window", {
      value: {
        caches: {
          open: async (name: string) => {
            let store = cacheStores.get(name);
            if (!store) {
              store = new MemoryCacheStore();
              cacheStores.set(name, store);
            }
            return store;
          },
          delete: async (name: string) => cacheStores.delete(name),
        },
      },
      configurable: true,
      writable: true,
    });

    vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:mock-${++objectUrlSeq}`);
    vi.spyOn(URL, "revokeObjectURL").mockImplementation((u) => {
      revokedUrls.push(u);
    });

    await clearAllProductImageCaches();
  });

  afterEach(async () => {
    await clearAllProductImageCaches();
    vi.restoreAllMocks();
  });

  describe("derivativeStoragePath", () => {
    it("maps workspace product photo paths to deterministic __thumbs and __medium WebP paths", () => {
      expect(derivativeStoragePath("ws-1/cb350-black.png", "thumb")).toBe("ws-1/__thumbs/cb350-black.webp");
      expect(derivativeStoragePath("ws-1/cb350-black.png", "medium")).toBe("ws-1/__medium/cb350-black.webp");
      expect(derivativeStoragePath("ws-1/cb350-black.png", "original")).toBe("ws-1/cb350-black.png");
    });

    it("handles nested paths, uppercase extensions, leading slashes, and full HTTP URLs", () => {
      expect(derivativeStoragePath("/ws-1/models/activa.JPG", "thumb")).toBe("ws-1/models/__thumbs/activa.webp");
      expect(derivativeStoragePath("flat-file.webp", "medium")).toBe("__medium/flat-file.webp");
      expect(derivativeStoragePath("https://cdn.example.com/bike.png", "thumb")).toBe("https://cdn.example.com/bike.png");
      expect(derivativeStoragePath("", "thumb")).toBe("");
    });
  });

  describe("multi-layer caching, deduplication & fallback", () => {
    it("fetches __thumbs derivative once, persists to Cache API, and serves subsequent calls from RAM with zero network", async () => {
      const path = "ws-honda/activa-black.png";
      const thumbPath = "ws-honda/__thumbs/activa-black.webp";

      createSignedStorageUrlsMock.mockResolvedValue({
        ok: true,
        data: [
          { path: thumbPath, signedUrl: "https://storage.local/signed-thumb?token=1", error: null },
          { path, signedUrl: "https://storage.local/signed-orig?token=1", error: null },
        ],
      });

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(new Blob(["webp-bytes"], { type: "image/webp" }), { status: 200 }),
      );

      // Concurrent calls deduplicate into a single fetch + sign
      const [u1, u2] = await Promise.all([
        loadProductImage(path, "thumb", "high"),
        loadProductImage(path, "thumb", "high"),
      ]);

      expect(u1).toBe("blob:mock-1");
      expect(u2).toBe("blob:mock-1");
      expect(createSignedStorageUrlsMock).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledWith(
        "https://storage.local/signed-thumb?token=1",
        expect.objectContaining({ mode: "cors" }),
      );

      // Synchronous RAM read returns immediately
      expect(getCachedProductImageSync(path, "thumb")).toBe("blob:mock-1");
      expect(getBestCachedPreviewSync(path)).toBe("blob:mock-1");

      // Persistent Cache API has stored the blob keyed by stable storagePath
      const store = cacheStores.get("smart-honda-product-img-v1");
      expect(store?.keysCount()).toBe(1);
    });

    it("falls back to original photo seamlessly when __thumbs derivative is missing (404)", async () => {
      const path = "ws-honda/legacy-bike.png";
      const thumbPath = "ws-honda/__thumbs/legacy-bike.webp";

      createSignedStorageUrlsMock.mockResolvedValue({
        ok: true,
        data: [
          { path: thumbPath, signedUrl: null, error: "Object not found" },
          { path, signedUrl: "https://storage.local/legacy-orig?token=2", error: null },
        ],
      });

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(new Blob(["orig-png-bytes"], { type: "image/png" }), { status: 200 }),
      );

      const url = await loadProductImage(path, "thumb", "high");
      expect(url).toBe("blob:mock-1");
      expect(fetchSpy).toHaveBeenCalledWith(
        "https://storage.local/legacy-orig?token=2",
        expect.anything(),
      );
    });
  });

  describe("surgical invalidation & logout wipe", () => {
    it("invalidateSingleProductImage removes ONLY the updated product and keeps other products cached", async () => {
      const p1 = "ws-honda/bike-1.webp";
      const p2 = "ws-honda/bike-2.webp";

      createSignedStorageUrlsMock.mockResolvedValue({
        ok: true,
        data: [
          { path: "ws-honda/__thumbs/bike-1.webp", signedUrl: "https://storage.local/t1", error: null },
          { path: p1, signedUrl: "https://storage.local/o1", error: null },
          { path: "ws-honda/__thumbs/bike-2.webp", signedUrl: "https://storage.local/t2", error: null },
          { path: p2, signedUrl: "https://storage.local/o2", error: null },
        ],
      });

      vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
        new Response(new Blob(["img"], { type: "image/webp" }), { status: 200 }),
      );

      await Promise.all([loadProductImage(p1, "thumb"), loadProductImage(p2, "thumb")]);
      expect(getCachedProductImageSync(p1, "thumb")).toBeTruthy();
      expect(getCachedProductImageSync(p2, "thumb")).toBeTruthy();

      // Surgically invalidate only bike-1
      await invalidateSingleProductImage(p1);

      expect(getCachedProductImageSync(p1, "thumb")).toBeNull();
      expect(getCachedProductImageSync(p2, "thumb")).toBeTruthy();
      expect(revokedUrls.length).toBe(1);
      expect(cacheStores.get("smart-honda-product-img-v1")?.keysCount()).toBe(1);
    });

    it("clearAllProductImageCaches wipes RAM and persistent Cache API store on logout", async () => {
      const p1 = "ws-honda/private-bike.webp";
      createSignedStorageUrlsMock.mockResolvedValue({
        ok: true,
        data: [
          { path: "ws-honda/__thumbs/private-bike.webp", signedUrl: "https://storage.local/t1", error: null },
          { path: p1, signedUrl: "https://storage.local/o1", error: null },
        ],
      });
      vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response(new Blob(["img"], { type: "image/webp" }), { status: 200 }),
      );

      await loadProductImage(p1, "thumb");
      expect(getCachedProductImageSync(p1, "thumb")).toBeTruthy();

      await clearAllProductImageCaches();

      expect(getCachedProductImageSync(p1, "thumb")).toBeNull();
      expect(cacheStores.has("smart-honda-product-img-v1")).toBe(false);
    });

    it("preloadProductThumbnails batches signing and respects limit", async () => {
      const paths = ["ws/a.webp", "ws/b.webp", "ws/c.webp", "ws/d.webp"];
      createSignedStorageUrlsMock.mockImplementation(async ({ paths: reqPaths }: { paths: string[] }) => ({
        ok: true,
        data: reqPaths.map((p) => ({ path: p, signedUrl: `https://storage.local/${p}`, error: null })),
      }));
      vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
        new Response(new Blob(["thumb"], { type: "image/webp" }), { status: 200 }),
      );

      await preloadProductThumbnails(paths, 2);

      expect(createSignedStorageUrlsMock).toHaveBeenCalledTimes(1);
      expect(getCachedProductImageSync("ws/a.webp", "thumb")).toBeTruthy();
      expect(getCachedProductImageSync("ws/b.webp", "thumb")).toBeTruthy();
      expect(getCachedProductImageSync("ws/c.webp", "thumb")).toBeNull();
    });
  });
});
