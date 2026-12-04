import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { getAccessToken } from "@/lib/tokenStorage";

const CourtsAuthContext = createContext(null);

/**
 * Courts booking auth = PlayFlash login.
 * Catalog (venues/slots) stays on VYBE; hold/pay/confirm hit PlayFlash courts-service.
 */
export function CourtsAuthProvider({ children }) {
  const { backendUser, isSignedIn, isLoaded } = useBackendAuth();
  const [accessToken, setAccessToken] = useState(null);

  const hydrate = useCallback(async () => {
    if (!isSignedIn) {
      setAccessToken(null);
      return null;
    }
    try {
      const token = await getAccessToken();
      setAccessToken(token || null);
      return token || null;
    } catch {
      setAccessToken(null);
      return null;
    }
  }, [isSignedIn]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const token = await hydrate();
      if (!mounted) return;
      setAccessToken(token);
    })();
    return () => {
      mounted = false;
    };
  }, [hydrate, backendUser]);

  const ensureCourtsAuth = useCallback(async () => {
    const token = accessToken || (await hydrate());
    if (!token || !isSignedIn) return null;
    return {
      accessToken: token,
      user: backendUser
        ? {
            ...backendUser,
            displayName:
              backendUser.name ||
              backendUser.username ||
              backendUser.email?.split("@")[0] ||
              "Player",
            phone: backendUser.phone || backendUser.phoneNumber || "",
            phoneDisplay: backendUser.phone || backendUser.phoneNumber || "",
            email: backendUser.email || "",
          }
        : null,
    };
  }, [accessToken, hydrate, isSignedIn, backendUser]);

  const user = useMemo(() => {
    if (!backendUser || !isSignedIn) return null;
    return {
      ...backendUser,
      displayName:
        backendUser.name ||
        backendUser.username ||
        backendUser.email?.split("@")[0] ||
        "Player",
      phone: backendUser.phone || backendUser.phoneNumber || "",
      phoneDisplay: backendUser.phone || backendUser.phoneNumber || "",
      email: backendUser.email || "",
    };
  }, [backendUser, isSignedIn]);

  const value = useMemo(
    () => ({
      user,
      accessToken: isSignedIn ? accessToken : null,
      isGuest: !isSignedIn || !accessToken,
      isLoaded,
      isSignedIn: Boolean(isSignedIn && accessToken),
      ensureCourtsAuth,
      clearSession: async () => setAccessToken(null),
      refreshSession: hydrate,
    }),
    [user, accessToken, isSignedIn, isLoaded, ensureCourtsAuth, hydrate],
  );

  return (
    <CourtsAuthContext.Provider value={value}>{children}</CourtsAuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(CourtsAuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within CourtsAuthProvider");
  }
  return ctx;
}
