import { useEffect, useRef } from "react";

/**
 * Flash AI → screens: after a confirmed change, screens showing that data refetch.
 * Scopes match the backend plan `refresh` values: "teams", "roster", "schedule", "bills".
 */
const listeners = new Set();

export const emitAIRefresh = (scopes = []) => {
  if (!scopes?.length) return;
  const changed = new Set(scopes);
  for (const listener of [...listeners]) {
    try {
      listener(changed);
    } catch {
      // A screen's refetch error must not stop the others.
    }
  }
};

export function useAIRefresh(scopes, onRefresh) {
  const callbackRef = useRef(onRefresh);
  callbackRef.current = onRefresh;
  const key = (scopes || []).join("|");

  useEffect(() => {
    const wanted = key.split("|").filter(Boolean);
    const listener = (changed) => {
      if (wanted.some((s) => changed.has(s))) callbackRef.current?.();
    };
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, [key]);
}
