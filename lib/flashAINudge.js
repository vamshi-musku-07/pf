import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * When the tab-bar "Hey, need assistance?" nudge may appear. It should feel helpful, never naggy:
 * - at most once a day, only on Home, never during a Flash AI call;
 * - not for people who used Flash AI in the last 3 days (they already know it's there);
 * - each tap on X backs off longer (2 days, then a week, then a month);
 * - ignoring it three times in a row (it auto-hides) backs off a week.
 */
const KEY = "flashai_nudge_state_v1";
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MIN_GAP = DAY;
const RECENT_USE = 3 * DAY;
const DISMISS_BACKOFF = [2 * DAY, 7 * DAY, 30 * DAY];
const IGNORE_LIMIT = 3;
const IGNORE_BACKOFF = 7 * DAY;

const EMPTY = { lastShown: 0, lastUsed: 0, snoozeUntil: 0, dismissals: 0, ignores: 0 };

const read = async () => {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
};

const write = (state) => AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});

const update = async (fn) => {
  const next = fn(await read());
  await write(next);
  return next;
};

export const shouldShowNudge = async (now = Date.now()) => {
  const s = await read();
  return now >= s.snoozeUntil && now - s.lastShown >= MIN_GAP && now - s.lastUsed >= RECENT_USE;
};

export const recordNudgeShown = () => update((s) => ({ ...s, lastShown: Date.now() }));

/** The user tapped X. */
export const recordNudgeDismissed = () =>
  update((s) => {
    const dismissals = s.dismissals + 1;
    const backoff = DISMISS_BACKOFF[Math.min(dismissals, DISMISS_BACKOFF.length) - 1];
    return { ...s, dismissals, ignores: 0, snoozeUntil: Date.now() + backoff };
  });

/** It timed out without any interaction. */
export const recordNudgeIgnored = () =>
  update((s) => {
    const ignores = s.ignores + 1;
    if (ignores < IGNORE_LIMIT) return { ...s, ignores };
    return { ...s, ignores: 0, snoozeUntil: Date.now() + IGNORE_BACKOFF };
  });

/** Flash AI was opened (from the nudge or anywhere else): no need to advertise it for a while. */
export const markFlashAIUsed = () => update((s) => ({ ...s, lastUsed: Date.now(), dismissals: 0, ignores: 0 }));
