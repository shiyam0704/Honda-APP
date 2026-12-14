import { memo, useEffect, useRef, useState } from "react";
import { ImageIcon, Loader2, ZoomIn } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getBestCachedPreviewSync,
  getCachedProductImageSync,
  loadProductImage,
  type ProductImageVariant,
} from "@/lib/product-image-cache";
import { cn } from "@/lib/utils";

/* ── Shared IntersectionObserver for Off-Screen Prefetch (320px lookahead) ── */

type VisibilityCallback = () => void;
const observerCallbacks = new WeakMap<Element, VisibilityCallback>();
let sharedObserver: IntersectionObserver | null = null;

function getSharedObserver(): IntersectionObserver | null {
  if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") return null;
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const cb = observerCallbacks.get(entry.target);
            if (cb) {
              observerCallbacks.delete(entry.target);
              sharedObserver?.unobserve(entry.target);
              cb();
            }
          }
        }
      },
      { rootMargin: "320px 0px" },
    );
  }
  return sharedObserver;
}

/* ── Reusable OptimizedProductImage Component ─────────────────────────────── */

export interface OptimizedProductImageProps {
  /** Immutable Supabase Storage path (`products.photo_url`), NOT an ephemeral signed URL. */
  path: string | null | undefined;
  alt: string;
  /** Which resolution tier to render (`thumb` = 160x120 table rows, `medium` = cards/modals, `original` = full-res). */
  variant?: ProductImageVariant;
  /** `high` = eager above-the-fold rows; `low` = lazy with 320px lookahead prefetch. */
  priority?: "high" | "low";
  className?: string;
  imgClassName?: string;
  fallbackIconClassName?: string;
  /** Optional click handler to open instant progressive full-size preview. */
  onPreviewClick?: () => void;
}

export const OptimizedProductImage = memo(function OptimizedProductImage({
  path,
  alt,
  variant = "thumb",
  priority = "low",
  className,
  imgClassName,
  fallbackIconClassName = "h-4 w-4 text-muted-foreground",
  onPreviewClick,
}: OptimizedProductImageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [src, setSrc] = useState<string | null>(() => getCachedProductImageSync(path, variant));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!path) {
      setSrc(null);
      return;
    }

    // 1. Instant synchronous RAM hit — zero flicker when filtering/sorting/revisiting!
    const syncHit = getCachedProductImageSync(path, variant);
    if (syncHit) {
      setSrc(syncHit);
      return;
    }

    let cancelled = false;
    const triggerLoad = () => {
      loadProductImage(path, variant, priority).then((url) => {
        if (cancelled) return;
        if (url) setSrc(url);
        else setFailed(true);
      });
    };

    // High-priority (first screen / active modal): load immediately
    if (priority === "high") {
      triggerLoad();
      return () => {
        cancelled = true;
      };
    }

    // Off-screen rows: observe with 320px lookahead so next screen prefetches before scrolling
    const el = containerRef.current;
    const obs = getSharedObserver();
    if (el && obs) {
      observerCallbacks.set(el, triggerLoad);
      obs.observe(el);
      return () => {
        cancelled = true;
        observerCallbacks.delete(el);
        obs.unobserve(el);
      };
    }

    triggerLoad();
    return () => {
      cancelled = true;
    };
  }, [path, variant, priority]);

  const inner = src && !failed ? (
    <img
      src={src}
      alt={alt}
      loading={priority === "high" ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={priority === "high" ? "high" : "low"}
      onError={() => setFailed(true)}
      className={cn("max-h-full max-w-full w-auto h-auto object-contain", imgClassName)}
    />
  ) : path && !failed ? (
    <div className="h-full w-full rounded bg-muted/40 animate-pulse" aria-hidden="true" />
  ) : (
    <ImageIcon className={fallbackIconClassName} />
  );

  if (onPreviewClick && path && !failed) {
    return (
      <div
        ref={containerRef}
        role="button"
        tabIndex={0}
        onClick={(e) => {
          e.stopPropagation();
          onPreviewClick();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            onPreviewClick();
          }
        }}
        title="Click to preview full image"
        className={cn("group/img relative cursor-zoom-in", className)}
      >
        {inner}
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded bg-black/0 opacity-0 transition-opacity group-hover/img:bg-black/25 group-hover/img:opacity-100">
          <ZoomIn className="h-3.5 w-3.5 text-white drop-shadow" />
        </span>
      </div>
    );
  }

  return (
    <div ref={containerRef} className={className}>
      {inner}
    </div>
  );
});

/* ── Instant Progressive Image Lightbox (Cached Thumb -> Full-Res Upgrade) ── */

export interface ProductImagePreviewTarget {
  path: string;
  name: string;
  sku?: string;
  subtitle?: string;
}

export function ProductImageLightbox({
  target,
  onClose,
}: {
  target: ProductImagePreviewTarget | null;
  onClose: () => void;
}) {
  const path = target?.path ?? null;
  const [displaySrc, setDisplaySrc] = useState<string | null>(() =>
    getBestCachedPreviewSync(path),
  );
  const [isFullRes, setIsFullRes] = useState<boolean>(
    () => !!(path && getCachedProductImageSync(path, "original")),
  );

  useEffect(() => {
    if (!path) {
      setDisplaySrc(null);
      setIsFullRes(false);
      return;
    }

    // Immediately show already-cached thumb/medium/original on frame 1 (zero blank screen!)
    const immediate = getBestCachedPreviewSync(path);
    const alreadyOrig = getCachedProductImageSync(path, "original");
    setDisplaySrc(immediate);
    setIsFullRes(!!alreadyOrig);

    let cancelled = false;

    // If not yet at full resolution, smoothly upgrade in background: medium (if no immediate) -> original
    if (!immediate) {
      loadProductImage(path, "medium", "high").then((medUrl) => {
        if (!cancelled && medUrl) {
          setDisplaySrc((prev) => prev ?? medUrl);
        }
      });
    }

    if (!alreadyOrig) {
      loadProductImage(path, "original", "high").then((origUrl) => {
        if (!cancelled && origUrl) {
          setDisplaySrc(origUrl);
          setIsFullRes(true);
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [path]);

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        {target && (
          <>
            <DialogHeader>
              <DialogTitle className="truncate pr-6">{target.name}</DialogTitle>
              <DialogDescription className="flex items-center gap-2 text-xs">
                {target.sku && <span className="font-mono">{target.sku}</span>}
                {target.subtitle && <span>· {target.subtitle}</span>}
              </DialogDescription>
            </DialogHeader>
            <div className="relative aspect-[4/3] w-full rounded-xl bg-gradient-to-b from-slate-50 to-slate-100 overflow-hidden flex items-center justify-center p-3">
              {displaySrc ? (
                <img
                  src={displaySrc}
                  alt={target.name}
                  decoding="async"
                  className="max-h-full max-w-full w-auto h-auto object-contain transition-opacity duration-200"
                />
              ) : (
                <ImageIcon className="h-10 w-10 text-muted-foreground" />
              )}
              {!isFullRes && (
                <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-background/85 backdrop-blur border border-border px-2 py-0.5 text-[10px] text-muted-foreground">
                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  Loading HD…
                </span>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
