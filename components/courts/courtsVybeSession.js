import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { getCourtsApiBaseUrl } from "./courtsApi";

const KEYS = {
  ACCESS: "courts_vybe_access_token",
  REFRESH: "courts_vybe_refresh_token",
  USER: "courts_vybe_user",
};

const REQUEST_TIMEOUT_MS = 25000;
const webMemory = new Map();

async function getItem(key) {
  try {
    if (Platform.OS === "web") {
      return webMemory.get(key) ?? null;
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function setItem(key, value) {
  try {
    if (Platform.OS === "web") {
      webMemory.set(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  } catch {
    // ignore
  }
}

async function deleteItem(key) {
  try {
    if (Platform.OS === "web") {
      webMemory.delete(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  } catch {
    // ignore
  }
}

export async function getCourtsVybeAccessToken() {
  return getItem(KEYS.ACCESS);
}

export async function getCourtsVybeRefreshToken() {
  return getItem(KEYS.REFRESH);
}

export async function getCourtsVybeUser() {
  const raw = await getItem(KEYS.USER);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function saveCourtsVybeSession({ accessToken, refreshToken, user }) {
  await Promise.all([
    accessToken ? setItem(KEYS.ACCESS, accessToken) : deleteItem(KEYS.ACCESS),
    refreshToken ? setItem(KEYS.REFRESH, refreshToken) : deleteItem(KEYS.REFRESH),
    user ? setItem(KEYS.USER, JSON.stringify(user)) : deleteItem(KEYS.USER),
  ]);
}

export async function clearCourtsVybeSession() {
  await Promise.all([
    deleteItem(KEYS.ACCESS),
    deleteItem(KEYS.REFRESH),
    deleteItem(KEYS.USER),
  ]);
}

function ensureAuthBase() {
  const base = getCourtsApiBaseUrl();
  if (!base) {
    const error = new Error(
      "Courts API URL is not set. Add EXPO_PUBLIC_COURTS_API_URL to app/.env",
    );
    error.code = "COURTS_API_URL_MISSING";
    throw error;
  }
  return base;
}

async function authFetch(path, body) {
  const base = ensureAuthBase();
  const url = `${base}${path.startsWith("/") ? path : `/${path}`}`;
  const request = fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  }).then(async (response) => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message =
        data?.error?.message || data?.message || `Request failed (${response.status})`;
      const error = new Error(message);
      error.status = response.status;
      error.code = data?.error?.code || "REQUEST_FAILED";
      error.details = data?.error?.details;
      throw error;
    }
    return data;
  });

  const timeout = new Promise((_, reject) => {
    setTimeout(() => {
      reject(new Error(`Request timed out after ${REQUEST_TIMEOUT_MS / 1000}s. API: ${base}`));
    }, REQUEST_TIMEOUT_MS);
  });

  return Promise.race([request, timeout]);
}

/** Public VYBE auth endpoints on the same gateway as partner Play APIs. */
export async function sendCourtsVybeOtp(phone, { channel = "sms" } = {}) {
  return authFetch("/api/auth/otp/send", { phone, channel });
}

export async function resendCourtsVybeOtp(phone, { channel = "sms" } = {}) {
  return authFetch("/api/auth/otp/resend", { phone, channel });
}

export async function verifyCourtsVybeOtp(phone, code) {
  const result = await authFetch("/api/auth/otp/verify", { phone, code });
  if (!result?.accessToken) {
    const error = new Error(result?.message || "Could not verify OTP");
    error.code = "OTP_VERIFY_FAILED";
    throw error;
  }
  await saveCourtsVybeSession({
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    user: result.user || result.publicUser || null,
  });
  return result;
}

let refreshInFlight = null;

export async function refreshCourtsVybeSession() {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const refreshToken = await getCourtsVybeRefreshToken();
    if (!refreshToken) {
      await clearCourtsVybeSession();
      return null;
    }
    try {
      const result = await authFetch("/api/auth/refresh", { refreshToken });
      if (!result?.accessToken) {
        await clearCourtsVybeSession();
        return null;
      }
      await saveCourtsVybeSession({
        accessToken: result.accessToken,
        refreshToken: result.refreshToken || refreshToken,
        user: result.user || (await getCourtsVybeUser()),
      });
      return result.accessToken;
    } catch {
      await clearCourtsVybeSession();
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function loadCourtsVybeSession() {
  const [accessToken, refreshToken, user] = await Promise.all([
    getCourtsVybeAccessToken(),
    getCourtsVybeRefreshToken(),
    getCourtsVybeUser(),
  ]);
  if (accessToken) {
    return { accessToken, refreshToken, user };
  }
  if (refreshToken) {
    const next = await refreshCourtsVybeSession();
    if (next) {
      return {
        accessToken: next,
        refreshToken: await getCourtsVybeRefreshToken(),
        user: await getCourtsVybeUser(),
      };
    }
  }
  return { accessToken: null, refreshToken: null, user: null };
}
