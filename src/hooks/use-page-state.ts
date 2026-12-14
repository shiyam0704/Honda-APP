import { useCallback, useEffect, useRef, useState } from "react";

const PAGE_STATE_PREFIX = "swp:page-state:v1:";
const memoryPageState = new Map<string, unknown>();

export function buildPageStateKey(
  workspaceId: string | undefined,
  userId: string | undefined,
  pageKey: string,
): string | null {
  if (!workspaceId || !userId || !pageKey) return null;
  return `${PAGE_STATE_PREFIX}${workspaceId}:${userId}:${pageKey}`;
}

export function readScopedPageState<T>(key: string | null): T | null {
  if (!key) return null;
  if (memoryPageState.has(key)) {
    return memoryPageState.get(key) as T;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    memoryPageState.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function writeScopedPageState<T>(key: string | null, value: T): void {
  if (!key) return;
  memoryPageState.set(key, value);
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota exceeded or restricted storage — RAM map still works
  }
}

/** Clears all saved page state (called automatically on logout / user switch). */
export function clearAllScopedPageState(): void {
  memoryPageState.clear();
  if (typeof window === "undefined") return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith(PAGE_STATE_PREFIX)) toRemove.push(k);
    }
    for (const k of toRemove) window.sessionStorage.removeItem(k);
  } catch {
    // Ignore storage restrictions
  }
}

/**
 * Preserves UI state (filters, search, active tab, view mode) scoped to
 * `(workspaceId, userId, pageKey)` across route switches and refreshes within the session.
 */
export function useScopedPageState<T>(
  workspaceId: string | undefined,
  userId: string | undefined,
  pageKey: string,
  initialValue: T,
): [T, (next: T | ((prev: T) => T)) => void] {
  const storageKey = buildPageStateKey(workspaceId, userId, pageKey);
  const initialRef = useRef(initialValue);

  const [value, setValue] = useState<T>(() => {
    const saved = readScopedPageState<T>(storageKey);
    return saved !== null ? saved : initialValue;
  });

  // Re-hydrate if workspace or user changes
  const prevKeyRef = useRef<string | null>(storageKey);
  useEffect(() => {
    if (prevKeyRef.current === storageKey) return;
    prevKeyRef.current = storageKey;
    const saved = readScopedPageState<T>(storageKey);
    setValue(saved !== null ? saved : initialRef.current);
  }, [storageKey]);

  const setPersisted = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        writeScopedPageState(storageKey, resolved);
        return resolved;
      });
    },
    [storageKey],
  );

  return [value, setPersisted];
}
