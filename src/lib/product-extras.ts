import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  listProductUsps,
  listVehicleModels,
  unwrap,
} from "@/services/database";
import { ensureSignedStorageUrls } from "@/lib/product-image-cache";

export interface ModelExtra { id: string; name: string; category_id: string; active: boolean; image_url: string | null; description: string | null }
export interface Usp { id: string; vehicle_model_id: string; title: string; detail: string | null; sort_order: number }

export function useModelsFull(wsId: string | undefined) {
  return useQuery({
    queryKey: ["vehicle_models_full", wsId],
    enabled: !!wsId,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    queryFn: async () => {
      return unwrap(
        await listVehicleModels<ModelExtra>(wsId!, {
          columns: "id, name, category_id, active, image_url, description",
        }),
      );
    },
  });
}

export function useUsps(wsId: string | undefined) {
  return useQuery({
    queryKey: ["product_usps", wsId],
    enabled: !!wsId,
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    queryFn: async () => {
      return unwrap(
        await listProductUsps<Usp>(wsId!, {
          columns: "id, vehicle_model_id, title, detail, sort_order",
        }),
      );
    },
  });
}

/** Signed URLs backed by the shared 50-minute batched signed-URL pool (never re-signs unchanged paths). */
export function useSignedPhotos(paths: (string | null | undefined)[]) {
  const [map, setMap] = useState<Record<string, string>>({});
  const key = Array.from(new Set(paths.filter(Boolean) as string[])).sort().join("|");
  useEffect(() => {
    const list = key ? key.split("|") : [];
    if (!list.length) return;
    let alive = true;
    ensureSignedStorageUrls(list).then((resolved) => {
      if (!alive) return;
      setMap((prev) => ({ ...prev, ...resolved }));
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return map;
}
