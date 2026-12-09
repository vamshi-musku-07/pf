import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  getCachedDeviceLocation,
  normalizePlace,
  setCachedDeviceLocation,
} from "./locationService";

const PlaceContext = createContext(null);

export function PlaceProvider({ children }) {
  const [place, setPlace] = useState(null);
  const [ready, setReady] = useState(false);
  const placeRef = useRef(null);

  useEffect(() => {
    let mounted = true;
    getCachedDeviceLocation()
      .then((cached) => {
        if (!mounted) return;
        if (cached) {
          placeRef.current = cached;
          setPlace(cached);
        }
      })
      .finally(() => {
        if (mounted) setReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const apply = useCallback(async (resolved) => {
    const next = normalizePlace(resolved);
    if (!next) return null;
    placeRef.current = next;
    setPlace(next);
    await setCachedDeviceLocation(next);
    return next;
  }, []);

  const value = useMemo(
    () => ({ place, ready, apply, placeRef }),
    [apply, place, ready]
  );

  return <PlaceContext.Provider value={value}>{children}</PlaceContext.Provider>;
}

export function usePlace() {
  const ctx = useContext(PlaceContext);
  if (!ctx) {
    throw new Error("usePlace must be used within PlaceProvider");
  }
  return ctx;
}
