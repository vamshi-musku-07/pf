import { useSyncExternalStore } from "react";

/**
 * Flash AI conversation state that outlives the Flash AI screen, so a Vapi voice call keeps
 * running (and its transcript keeps filling in) while the user browses other pages.
 * Only an explicit stop ends the call.
 */
let state = { messages: [], phase: "idle", live: false };
const listeners = new Set();

const emit = () => listeners.forEach((l) => l());

export const getFlashAIState = () => state;

export const setFlashAIState = (patch) => {
  const next = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...next };
  emit();
};

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useFlashAIState = (selector) =>
  useSyncExternalStore(subscribe, () => selector(state), () => selector(state));

/** Ref-like holders shared by every mount of the Flash AI screen. */
export const flashAIRefs = {
  session: { current: null },
  vapi: { current: null },
  phase: { current: "idle" },
  live: { current: false },
  planIds: { current: new Set() },
  planStatus: { current: new Map() },
  planPoll: { current: null },
  micCheck: { current: null },
  pendingVapiText: { current: null },
  shownCourts: { current: [] },
  // Full notification items behind the digest shared with the session, plus stable id → ref ("n1") map.
  notifications: { current: [] },
  notificationRefs: { current: new Map() },
  notificationsUsedAt: { current: 0 },
  // Last voice-call card action applied from the server queue ({ sid, seq }).
  actionCursor: { current: { sid: null, seq: 0 } },
  actionPulling: { current: false },
};

export const isFlashAICallActive = () => Boolean(flashAIRefs.vapi.current);

/** Ends the Vapi call and resets the live state. Safe to call when no call is running. */
export const stopFlashAICall = () => {
  clearInterval(flashAIRefs.planPoll.current);
  flashAIRefs.planPoll.current = null;
  clearTimeout(flashAIRefs.micCheck.current);
  const client = flashAIRefs.vapi.current;
  flashAIRefs.vapi.current = null;
  if (client) {
    try { client.stop(); } catch {}
    client.removeAllListeners?.();
  }
  flashAIRefs.live.current = false;
  flashAIRefs.phase.current = "idle";
  setFlashAIState({ live: false, phase: "idle" });
  return Boolean(client);
};

/** Clears the conversation (used by "New chat"). */
export const resetFlashAIConversation = () => {
  flashAIRefs.session.current = null;
  flashAIRefs.planIds.current = new Set();
  flashAIRefs.planStatus.current = new Map();
  flashAIRefs.shownCourts.current = [];
  flashAIRefs.notifications.current = [];
  flashAIRefs.notificationRefs.current = new Map();
  flashAIRefs.notificationsUsedAt.current = 0;
  flashAIRefs.actionCursor.current = { sid: null, seq: 0 };
  setFlashAIState({ messages: [] });
};
