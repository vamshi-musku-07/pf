import { cachedLocation } from "@/lib/flashAILocation";
import { flashAIRefs } from "@/lib/flashAISession";
import { updateFlashAIContextAPI } from "@/services/FlashAIApi";

/**
 * The screen the user was on before opening Flash AI, so "this team" or "here" refers to
 * what they were looking at. Updated by the root layout's route watcher.
 */
const ASSISTANT_ROUTES = new Set(["/flash-ai", "/help-center"]);
const SYNC_DELAY_MS = 600;

let lastScreen = { pathname: null, params: {} };
let syncTimer = null;
let lastSyncedKey = "";

/** A voice call keeps running across screens; keep its session pointed at the current screen. */
const syncActiveCall = () => {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    const sid = flashAIRefs.session.current;
    if (!sid || !flashAIRefs.vapi.current) return;
    const key = `${sid}|${lastScreen.pathname}|${JSON.stringify(lastScreen.params)}`;
    if (key === lastSyncedKey) return;
    lastSyncedKey = key;
    updateFlashAIContextAPI(sid, { ...lastScreen, location: cachedLocation() }).catch(() => {
      lastSyncedKey = "";
    });
  }, SYNC_DELAY_MS);
};

export const rememberScreen = (pathname, params) => {
  if (!pathname || ASSISTANT_ROUTES.has(pathname)) return;
  const flat = {};
  for (const [k, v] of Object.entries(params || {})) {
    const value = Array.isArray(v) ? v[0] : v;
    if (typeof value === "string") flat[k] = value;
  }
  lastScreen = { pathname, params: flat };
  syncActiveCall();
};

export const getLastScreen = () => lastScreen;
