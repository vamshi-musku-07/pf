/**
 * Lazy loader for @vapi-ai/react-native.
 * Keeps the screen working in Expo Go (or without Vapi keys) by falling back to the
 * built-in push-to-talk / live-talk flow when native Daily/WebRTC modules aren't linked.
 */
const PUBLIC_KEY = (process.env.EXPO_PUBLIC_VAPI_PUBLIC_KEY || "").trim();
const ASSISTANT_ID = (process.env.EXPO_PUBLIC_VAPI_ASSISTANT_ID || "").trim();

let cachedCtor;

const loadVapiCtor = () => {
  if (cachedCtor !== undefined) return cachedCtor;
  try {
    const mod = require("@vapi-ai/react-native");
    cachedCtor = mod?.default || mod || null;
  } catch {
    cachedCtor = null;
  }
  return cachedCtor;
};

export const isVapiAvailable = () => Boolean(PUBLIC_KEY && ASSISTANT_ID && loadVapiCtor());

export const getVapiAssistantId = () => ASSISTANT_ID;

export const createVapiClient = () => {
  const Vapi = loadVapiCtor();
  if (!Vapi || !PUBLIC_KEY) return null;
  return new Vapi(PUBLIC_KEY);
};
