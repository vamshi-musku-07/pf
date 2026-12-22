import { buildNotificationsFeed } from "@/lib/notificationsFeed";
import {
  readNotificationsCache,
  writeNotificationsCache,
  isNotificationsCacheFresh,
} from "@/lib/notificationsFeedCache";
import { refreshNotificationBadge } from "@/lib/notificationBadge";
import { resolveNotificationOnDismiss, resolveNotificationOnOpen } from "@/lib/notificationActions";
import {
  clearAllNotifications,
  filterNotificationsByStore,
  getNotificationUserId,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/notificationsStore";
import { openTeamInvitation } from "@/lib/openTeamInvitation";
import { flashAIRefs } from "@/lib/flashAISession";

/**
 * Flash AI reads the same feed as the Notifications screen (cache first, network when stale),
 * shares a compact digest with the AI session, and applies read/delete/open with the screen's own
 * store and actions, so the badge, the screen and Flash always agree.
 */
const MAX_DIGEST = 30;
const FEED_TIMEOUT_MS = 6000;
const RECENT_USE_MS = 5 * 60 * 1000;

const NOTIFICATION_INTENT =
  /\b(notif\w*|alerts?|inbox|unread|mark(ed)?\b.*\bread|read (it|them|all|those|that)|delete (it|them|all|those|that|the)|clear (it|them|all|the)|dismiss|what('?s| is) new|anything new|any updates?)\b/i;

/** Send the digest only when the turn is about notifications (or follows a notification turn). */
export const wantsNotifications = (message) =>
  NOTIFICATION_INTENT.test(String(message || "")) ||
  Date.now() - flashAIRefs.notificationsUsedAt.current < RECENT_USE_MS;

export const markNotificationsUsed = () => {
  flashAIRefs.notificationsUsedAt.current = Date.now();
};

const withTimeout = (promise, ms) =>
  Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);

/** The visible feed (deleted removed, isRead applied), newest first. Falls back to cache on network trouble. */
export const loadNotifications = async (backendUser, { allowNetwork = true } = {}) => {
  const userId = getNotificationUserId(backendUser);
  let feed = await readNotificationsCache(userId).catch(() => null);
  if (allowNetwork && (!Array.isArray(feed) || !isNotificationsCacheFresh(userId))) {
    try {
      feed = await withTimeout(buildNotificationsFeed(backendUser), FEED_TIMEOUT_MS);
      writeNotificationsCache(userId, feed).catch(() => {});
    } catch {
      // keep the cached feed
    }
  }
  if (!Array.isArray(feed)) return null;
  const { notifications } = await filterNotificationsByStore(feed, userId);
  return notifications;
};

/** Stable refs for the whole conversation: an item keeps "n3" even after others are deleted. */
const refFor = (id) => {
  const map = flashAIRefs.notificationRefs.current;
  if (!map.has(id)) map.set(id, `n${map.size + 1}`);
  return map.get(id);
};

/** Remembers the full items locally and returns the compact digest the server sees. */
export const toNotificationDigest = (items) => {
  const list = (items || []).slice(0, MAX_DIGEST);
  flashAIRefs.notifications.current = list;
  return list.map((n) => ({
    id: String(n.id),
    ref: refFor(String(n.id)),
    type: n.type || "update",
    title: String(n.title || "").slice(0, 200),
    body: String(n.body || "").slice(0, 400),
    time: n.time && !Number.isNaN(new Date(n.time).getTime()) ? new Date(n.time).toISOString() : null,
    isRead: Boolean(n.isRead),
  }));
};

export const loadNotificationDigest = async (backendUser, options) => {
  const items = await loadNotifications(backendUser, options);
  return items ? toNotificationDigest(items) : null;
};

// Same ranking as the server's get_notifications, so voice calls show the cards Flash is reading.
const TYPE_RULES = [
  [/invit/, 5],
  [/assign/, 4],
  [/tricount|bill|expense|settle|payment|owe/, 4],
  [/join|request|query|question/, 4],
  [/retire/, 3],
  [/message|chat/, 3],
  [/event|schedule|match|game/, 3],
  [/comment|reply|mention/, 2],
  [/like|reaction/, 1],
];
const weightOf = (text) => TYPE_RULES.find(([re]) => re.test(String(text || "").toLowerCase()))?.[1];

const importance = (n, now) => {
  const ageH = n.time ? Math.max(0, (now - new Date(n.time).getTime()) / 3600000) : 0;
  const recency = n.time ? Math.pow(0.5, ageH / 48) : 0.5;
  return (weightOf(n.type) ?? weightOf(n.title) ?? 2) * 2 + (n.isRead ? 0 : 4) + recency * 3;
};

export const rankNotifications = (items, { filter = "important", limit = 3 } = {}) => {
  const now = Date.now();
  let list = filter === "unread" ? items.filter((n) => !n.isRead) : [...items];
  if ((filter || "important") === "important") list.sort((a, b) => importance(b, now) - importance(a, now));
  return list.slice(0, Math.min(10, Math.max(1, Number(limit) || 3)));
};

const byRef = (ref) => {
  for (const [id, r] of flashAIRefs.notificationRefs.current) if (r === String(ref).toLowerCase()) return id;
  return null;
};

/** Turns server action ids, or voice tool args (refs / scope), into the local items. */
export const resolveNotificationTargets = ({ ids = null, refs = null, scope = null } = {}) => {
  const items = flashAIRefs.notifications.current || [];
  if (scope === "all") return items;
  if (scope === "all_unread") return items.filter((n) => !n.isRead);
  if (scope === "all_read") return items.filter((n) => n.isRead);
  const wanted = new Set((ids || (refs || []).map(byRef)).filter(Boolean).map(String));
  return items.filter((n) => wanted.has(String(n.id)));
};

/** Marks read or deletes, exactly like the Notifications screen; returns how many changed. */
export const applyNotificationUpdate = async (backendUser, operation, targets) => {
  const userId = getNotificationUserId(backendUser);
  if (!targets?.length || !userId) return 0;
  const ids = targets.map((n) => n.id);
  if (operation === "delete") {
    await Promise.all(targets.map((item) => resolveNotificationOnDismiss(item, userId).catch(() => {})));
    await clearAllNotifications(ids, userId);
    const gone = new Set(ids);
    flashAIRefs.notifications.current = flashAIRefs.notifications.current.filter((n) => !gone.has(n.id));
  } else {
    await markAllNotificationsRead(ids, userId);
    await Promise.all(targets.map((item) => resolveNotificationOnOpen(item, userId).catch(() => {})));
    const read = new Set(ids);
    flashAIRefs.notifications.current = flashAIRefs.notifications.current.map((n) => (read.has(n.id) ? { ...n, isRead: true } : n));
  }
  refreshNotificationBadge();
  return ids.length;
};

/** Opens what the notification is about; same routing as tapping it on the Notifications screen. */
export const openNotificationItem = async (router, backendUser, item) => {
  if (!item) return;
  const userId = getNotificationUserId(backendUser);
  await markNotificationRead(item.id, userId).catch(() => {});
  await resolveNotificationOnOpen(item, userId).catch(() => {});
  flashAIRefs.notifications.current = flashAIRefs.notifications.current.map((n) => (n.id === item.id ? { ...n, isRead: true } : n));
  refreshNotificationBadge();

  const backTo = "/flash-ai";
  if (item.type === "invitation") {
    await openTeamInvitation(router, item.params || {}, { backTo });
    return;
  }
  if (item.route === "/team/[teamId]" || item.route === "/tricount") {
    router.push({ pathname: item.route, params: { ...(item.params || {}), backTo } });
    return;
  }
  const postId = item.params?.postId || item.postId;
  if (postId) {
    router.push({ pathname: "/post/[postId]", params: { postId: String(postId), backTo } });
    return;
  }
  if (item.type === "community" || item.route === "/post/[postId]") {
    router.push({ pathname: "/(tabs)/posts", params: { backTo } });
    return;
  }
  if (item.route) router.push({ pathname: item.route, params: { ...(item.params || {}), backTo } });
  else router.push({ pathname: "/notifications", params: { backTo } });
};
