import createApiService from "@/lib/apiService";
import { AI_API_URL } from "@/config/api";

const flashAiApi = createApiService(AI_API_URL);

// A turn can run several lookups; allow longer than the default 30 s.
const CHAT_TIMEOUT_MS = 60000;

const deviceTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
};

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const CONTEXT_PARAM_KEYS = ["teamId", "groupId", "playerId"];

const contextParams = (params = {}) =>
  Object.fromEntries(
    CONTEXT_PARAM_KEYS.filter((k) => typeof params[k] === "string" && OBJECT_ID.test(params[k])).map((k) => [k, params[k]]),
  );

const validLocation = (loc) =>
  loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng) ? { lat: loc.lat, lng: loc.lng } : null;

const buildContext = ({ pathname = null, params = {}, location = null }) => {
  const loc = validLocation(location);
  return { pathname, timezone: deviceTimezone(), params: contextParams(params), ...(loc ? { location: loc } : {}) };
};

export const getFlashAIConfigAPI = () =>
  flashAiApi.get("/config", { timeout: 10000 }).then((r) => r.data?.data || {});

/**
 * @param {{ message: string, sessionId?: string|null, pathname?: string, params?: { teamId?: string, groupId?: string, playerId?: string }, mode?: "text"|"voice" }} input
 * Only verified ids are used by the server; anything else in params is ignored.
 */
export const sendFlashAIMessageAPI = ({ message, sessionId = null, pathname = null, params = {}, mode = "text", userName = "", notifications = null, location = null }) =>
  flashAiApi
    .post(
      "/chat",
      {
        sessionId,
        message,
        mode,
        userName,
        ...(notifications ? { notifications } : {}),
        context: buildContext({ pathname, params, location }),
      },
      { timeout: CHAT_TIMEOUT_MS },
    )
    .then((r) => r.data?.data || {});

const audioMimeType = (uri = "") => {
  const ext = (uri.split(".").pop() || "").split("?")[0].toLowerCase();
  return { m4a: "audio/mp4", mp4: "audio/mp4", aac: "audio/aac", caf: "audio/x-caf", wav: "audio/wav", "3gp": "audio/3gpp", webm: "audio/webm" }[ext] || "audio/mp4";
};

/** Uploads a recorded clip and returns the transcript text ("" when nothing was heard). */
export const transcribeFlashAIAudioAPI = (uri) => {
  const type = audioMimeType(uri);
  const form = new FormData();
  form.append("audio", { uri, name: `speech.${type === "audio/wav" ? "wav" : "m4a"}`, type });
  return flashAiApi
    .post("/transcribe", form, { timeout: 45000 })
    .then((r) => r.data?.data?.text || "");
};

/** User-facing text for a failed Flash AI request. */
export const flashAIErrorMessage = (err) => {
  const status = err?.response?.status;
  const serverMessage = err?.response?.data?.message;
  if (status === 409) return "Still working on your previous message. Give me a second.";
  if (status === 429) return serverMessage || "You're sending messages too quickly. Please wait a moment.";
  if (status === 413) return "That recording was too long. Try a shorter question.";
  if (status === 503) return "Flash AI is unavailable right now. Please try again in a bit.";
  if (status === 502 || status === 504) return "Flash AI is offline right now. Please try again in a bit.";
  if (status === 400) return "I couldn't read that. Please try again.";
  return "I'm having trouble connecting right now. Check your internet and try again.";
};

// A confirmed plan runs its steps one by one before answering.
const PLAN_TIMEOUT_MS = 120000;
const planPath = (planId) => `/plans/${encodeURIComponent(planId)}`;

export const getFlashAIPlanAPI = (planId) =>
  flashAiApi.get(planPath(planId), { timeout: 15000 }).then((r) => r.data?.data?.plan || null);

/** argsHash proves the user confirmed exactly the card they saw. */
export const confirmFlashAIPlanAPI = (planId, argsHash) =>
  flashAiApi
    .post(`${planPath(planId)}/confirm`, { argsHash }, { timeout: PLAN_TIMEOUT_MS })
    .then((r) => r.data?.data?.plan || null);

export const retryFlashAIPlanAPI = (planId, argsHash) =>
  flashAiApi
    .post(`${planPath(planId)}/retry`, { argsHash }, { timeout: PLAN_TIMEOUT_MS })
    .then((r) => r.data?.data?.plan || null);

export const cancelFlashAIPlanAPI = (planId) =>
  flashAiApi.post(`${planPath(planId)}/cancel`, {}, { timeout: 15000 }).then((r) => r.data?.data?.plan || null);

/** User-facing text for a failed confirm/cancel/retry. */
export const flashAIPlanErrorMessage = (err) => {
  const code = err?.response?.data?.code;
  if (code === "PLAN_EXPIRED") return "This request expired. Ask Flash AI again.";
  if (code === "PLAN_CHANGED") return "This request changed. Check the latest card.";
  if (code === "PLAN_BUSY") return "Already working on it…";
  if (code === "PLAN_NOT_PENDING" || code === "PLAN_NOT_CANCELLABLE") return "This request was already handled.";
  if (err?.response?.status === 503) return "Changes from Flash AI are unavailable right now.";
  if (err?.response?.status === 404) return "This request is no longer available.";
  return "Couldn't reach Flash AI. Check your connection and try again.";
};

export const endFlashAISessionAPI = (sessionId) =>
  flashAiApi.delete(`/sessions/${encodeURIComponent(sessionId)}`).then((r) => r.data);

export const bindFlashAIVapiAPI = ({ pathname = null, params = {}, userName = "", notifications = null, location = null } = {}) =>
  flashAiApi
    .post(
      "/vapi/bind",
      { context: buildContext({ pathname, params, location }), userName, ...(notifications ? { notifications } : {}) },
      { timeout: 15000 },
    )
    .then((r) => r.data?.data || {});

/** Tells a running session which screen the user is on now, so "this team" stays correct during a call. */
export const updateFlashAIContextAPI = (sessionId, { pathname = null, params = {}, location = null } = {}) =>
  flashAiApi
    .put(
      `/sessions/${encodeURIComponent(sessionId)}/context`,
      { context: buildContext({ pathname, params, location }) },
      { timeout: 10000 },
    )
    .then((r) => r.data?.data || {});

/** Tells the session which court cards are on screen, so "this court" / "the second one" can be resolved. */
export const shareFlashAICourtsAPI = (sessionId, courts) =>
  flashAiApi
    .put(`/sessions/${encodeURIComponent(sessionId)}/courts`, { courts }, { timeout: 10000 })
    .then((r) => r.data?.data || {});

/** Shares the user's notification digest so Flash can read, open, mark read or delete them. */
export const shareFlashAINotificationsAPI = (sessionId, notifications) =>
  flashAiApi
    .put(`/sessions/${encodeURIComponent(sessionId)}/notifications`, { notifications }, { timeout: 10000 })
    .then((r) => r.data?.data || {});

/** Latest change proposal in a session (used to show cards proposed during a Vapi call). */
export const getFlashAISessionPlanAPI = (sessionId) =>
  flashAiApi
    .get(`/sessions/${encodeURIComponent(sessionId)}/plan`, { timeout: 10000 })
    .then((r) => r.data?.data?.plan || null);

/** Event cards produced by tools during a voice call, after sequence `after` ({ seq, actions: [{ seq, action }] }). */
export const getFlashAIQueuedActionsAPI = (sessionId, after = 0) =>
  flashAiApi
    .get(`/sessions/${encodeURIComponent(sessionId)}/actions`, { params: { after }, timeout: 8000 })
    .then((r) => r.data?.data || { seq: after, actions: [] });

/** Personalized, varied opening line ({ lead, italic, subtitle, spoken }). Short timeout: the screen has a local fallback. */
export const getFlashAIGreetingAPI = ({ userName = "" } = {}) =>
  flashAiApi
    .get("/greeting", { params: { userName, timezone: deviceTimezone() || "" }, timeout: 4000 })
    .then((r) => r.data?.data || null);
