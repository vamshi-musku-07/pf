import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/constants/typography";
import { LUMA } from "@/components/events/EventsHome";
import { markEventNotificationsReadAPI } from "@/services/EventApi";

const FONT = {
  heading: fonts.oswaldBold,
  side: fonts.semiBold,
  sideBold: fonts.bold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
};

const EMPTY_ART = require("@/assets/images/events/notifications-empty.png");
const SPARKLE = require("@/assets/images/events/notifications-sparkle.png");

function formatRelative(dateValue) {
  if (!dateValue) return "";
  const t = new Date(dateValue).getTime();
  if (Number.isNaN(t)) return "";
  const diff = Date.now() - t;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? "" : "s"} ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "1 day ago";
  if (days < 7) return `${days} days ago`;
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function groupLabel(dateValue) {
  const t = new Date(dateValue).getTime();
  if (Number.isNaN(t)) return "Earlier";
  const days = (Date.now() - t) / 86400000;
  if (days < 1) return "Today";
  if (days < 7) return "This week";
  if (days < 31) return "This month";
  return "Earlier";
}

function displayActor(name) {
  const raw = String(name || "").trim();
  if (!raw) return "Someone";
  const lower = raw.toLowerCase();
  if (["someone", "host", "user", "anonymous", "guest"].includes(lower)) {
    return "Someone";
  }
  if (!raw.includes("@")) return raw;
  const local = raw.split("@")[0].replace(/[._+-]+/g, " ").trim();
  return local || "Someone";
}

/** Build Luma/IG-style message parts from a first-class event notification. */
function buildMessageParts(n) {
  const actor = displayActor(n.actorName);
  const eventTitle = String(n.eventTitle || "").trim();
  const type = String(n.type || "");
  const body = String(n.body || "").trim();

  const parts = [];
  const push = (text, bold = false) => {
    if (!text) return;
    parts.push({ text, bold });
  };

  switch (type) {
    case "participant_joined":
      push(actor || "Someone", true);
      push(" joined ");
      push(eventTitle || "your event", true);
      break;
    case "comment":
      push(actor || "Someone", true);
      push(" commented on ");
      push(eventTitle || "an event", true);
      if (body) push(`\n${body.split(" · ")[0]}`);
      break;
    case "comment_reply":
      push(actor || "Someone", true);
      push(" replied to your comment on ");
      push(eventTitle || "an event", true);
      if (body) push(`\n${body.split(" · ")[0]}`);
      break;
    case "comment_like":
      push(actor || "Someone", true);
      push(" liked your comment on ");
      push(eventTitle || "an event", true);
      break;
    case "photo":
      push(actor || "Someone", true);
      push(" added a photo to ");
      push(eventTitle || "an event", true);
      break;
    case "announcement":
      push("New announcement in ");
      push(eventTitle || "an event", true);
      if (body) push(`\n${body.split(" · ")[0]}`);
      break;
    case "recap":
      push("Recap posted for ");
      push(eventTitle || "an event", true);
      break;
    case "update":
      push(eventTitle || "An event", true);
      push(" was updated");
      break;
    case "status_cancelled":
    case "event_cancelled":
      push(eventTitle || "An event", true);
      push(" was cancelled");
      break;
    case "status_active":
      push(eventTitle || "An event", true);
      push(" was reopened");
      break;
    case "event_like":
      push(actor || "Someone", true);
      push(" liked ");
      push(eventTitle || "an event", true);
      break;
    default:
      push(n.title || "Notification", true);
      if (body) push(`\n${body}`);
  }

  return parts;
}

/** Map event-service feed rows into UI notification rows. */
export function mapEventFeedNotifications(feed = []) {
  const items = [];
  const seen = new Set();

  (feed || []).forEach((n) => {
    const id = n.id || n._id;
    if (!id || seen.has(String(id))) return;
    seen.add(String(id));

    const messageParts = buildMessageParts(n);
    if (!messageParts.length) return;

    items.push({
      id: String(id),
      eventId: n.eventId || null,
      commentId: n.commentId || null,
      image: n.eventImage || null,
      messageParts,
      createdAt: n.createdAt || Date.now(),
      type: n.type || "event",
      unread: n.unread !== false && !n.readAt,
      actorName: n.actorName || "",
    });
  });

  items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  return items;
}

/** @deprecated */
export function mapInboxToEventNotifications(inbox = [], eventsById = {}) {
  return mapEventFeedNotifications(
    (inbox || []).map((n) => ({
      id: n.id,
      type: n.data?.type || n.type,
      actorName: n.data?.actorName || "",
      eventId: n.data?.eventId || n.eventId,
      eventTitle: eventsById[String(n.data?.eventId)]?.title || "",
      eventImage:
        eventsById[String(n.data?.eventId)]?.bannerUrl ||
        eventsById[String(n.data?.eventId)]?.photos?.[0]?.url ||
        null,
      title: n.title,
      body: n.body,
      createdAt: n.createdAt,
      readAt: null,
      unread: true,
    }))
  );
}

export function buildEventNotifications() {
  return [];
}

function NotifRow({ item, unread, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={styles.row}>
      {item.image ? (
        <Image source={{ uri: item.image }} style={styles.thumb} />
      ) : (
        <View style={[styles.thumb, styles.thumbFallback]}>
          <Ionicons
            name={
              item.type === "comment_reply" || item.type === "comment"
                ? "chatbubble-ellipses"
                : item.type === "comment_like" || item.type === "event_like"
                  ? "heart"
                  : "calendar"
            }
            size={22}
            color={LUMA.textDim}
          />
        </View>
      )}
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={styles.message} numberOfLines={3}>
          {(item.messageParts || []).map((p, i) => (
            <Text
              key={i}
              style={{
                color: p.bold ? LUMA.text : "#D4D4D8",
                fontFamily: p.bold ? FONT.sideBold : FONT.body,
                fontSize: 14,
                lineHeight: 20,
              }}
            >
              {p.text}
            </Text>
          ))}
        </Text>
        <Text style={styles.time}>{formatRelative(item.createdAt)}</Text>
      </View>
      {unread ? <View style={styles.unreadDot} /> : <View style={{ width: 8 }} />}
    </TouchableOpacity>
  );
}

export default function EventsNotifications({
  items = [],
  refreshing = false,
  onRefresh,
  onOpenEvent,
  onItemsUpdated,
}) {
  const insets = useSafeAreaInsets();
  const [localUnread, setLocalUnread] = useState({});
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const next = {};
    (items || []).forEach((it) => {
      if (it?.id) next[it.id] = !!it.unread;
    });
    setLocalUnread(next);
  }, [items]);

  const markServerRead = useCallback(async (ids) => {
    try {
      await markEventNotificationsReadAPI(ids);
      onItemsUpdated?.();
    } catch {
      // local UI still updates; sync on next refresh
    }
  }, [onItemsUpdated]);

  const markAllRead = useCallback(() => {
    const ids = (items || []).map((it) => it.id).filter(Boolean);
    const next = { ...localUnread };
    ids.forEach((id) => {
      next[id] = false;
    });
    setLocalUnread(next);
    setMenuOpen(false);
    if (ids.length) markServerRead(ids);
  }, [items, localUnread, markServerRead]);

  const markOne = useCallback(
    (id) => {
      if (!id || localUnread[id] === false) return;
      setLocalUnread((prev) => ({ ...prev, [id]: false }));
      markServerRead([id]);
    },
    [localUnread, markServerRead],
  );

  const sections = useMemo(() => {
    const map = new Map();
    (items || []).forEach((it) => {
      const label = groupLabel(it.createdAt);
      if (!map.has(label)) map.set(label, []);
      map.get(label).push(it);
    });
    const order = ["Today", "This week", "This month", "Earlier"];
    return order
      .filter((k) => map.has(k))
      .map((title) => ({ title, data: map.get(title) }));
  }, [items]);

  const isEmpty = !(items || []).length;

  return (
    <View style={{ flex: 1, backgroundColor: LUMA.bg }}>
      <View
        style={{
          paddingTop: Math.max(insets.top, 8),
          paddingHorizontal: 16,
          paddingBottom: 10,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
          <Text
            style={{
              color: LUMA.text,
              fontSize: 28,
              fontFamily: FONT.heading,
              letterSpacing: 0.2,
            }}
          >
            Notifications
          </Text>
          <Image
            source={SPARKLE}
            style={{ width: 22, height: 22, marginLeft: 4, marginTop: 2 }}
            resizeMode="contain"
          />
        </View>

        <TouchableOpacity
          onPress={() => setMenuOpen(true)}
          activeOpacity={0.85}
          style={styles.moreBtn}
          hitSlop={8}
        >
          <Ionicons name="ellipsis-horizontal" size={18} color={LUMA.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingBottom: 28,
          flexGrow: isEmpty ? 1 : undefined,
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={!!refreshing}
              onRefresh={onRefresh}
              tintColor={LUMA.accent}
              colors={[LUMA.accent]}
            />
          ) : undefined
        }
      >
        {isEmpty ? (
          <View style={styles.emptyWrap}>
            <Image source={EMPTY_ART} style={styles.emptyArt} resizeMode="contain" />
            <Text style={styles.emptyTitle}>No notifications yet</Text>
            <Text style={styles.emptyBody}>
              Replies, joins, and updates about your events will show up here.
            </Text>
          </View>
        ) : (
          sections.map((section) => (
            <View key={section.title} style={{ marginTop: 18 }}>
              <Text style={styles.sectionLabel}>{section.title}</Text>
              {section.data.map((item) => (
                <NotifRow
                  key={item.id}
                  item={item}
                  unread={localUnread[item.id] !== false && !!item.unread}
                  onPress={() => {
                    markOne(item.id);
                    if (item.eventId) onOpenEvent?.(item.eventId);
                  }}
                />
              ))}
            </View>
          ))
        )}
      </ScrollView>

      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable style={styles.menuBackdrop} onPress={() => setMenuOpen(false)}>
          <View style={[styles.menuCard, { top: Math.max(insets.top, 8) + 48 }]}>
            <TouchableOpacity
              onPress={markAllRead}
              activeOpacity={0.85}
              style={styles.menuItem}
            >
              <Ionicons name="checkmark-done-outline" size={18} color={LUMA.text} />
              <Text style={styles.menuItemText}>Mark all as read</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  moreBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#2A2A2E",
    alignItems: "center",
    justifyContent: "center",
  },
  sectionLabel: {
    color: LUMA.text,
    fontSize: 15,
    fontFamily: FONT.sideBold,
    paddingHorizontal: 16,
    marginBottom: 6,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: LUMA.surfaceAlt,
  },
  thumbFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  message: {
    color: "#D4D4D8",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONT.body,
  },
  time: {
    marginTop: 4,
    color: LUMA.textFaint,
    fontSize: 12,
    fontFamily: FONT.body,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: LUMA.accent,
  },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 36,
    paddingBottom: 40,
    minHeight: 420,
    backgroundColor: "transparent",
  },
  emptyArt: {
    width: 220,
    height: 220,
    marginBottom: 18,
    backgroundColor: "transparent",
  },
  emptyTitle: {
    color: LUMA.text,
    fontSize: 18,
    fontFamily: FONT.sideBold,
    textAlign: "center",
    marginBottom: 8,
  },
  emptyBody: {
    color: LUMA.textDim,
    fontSize: 14,
    fontFamily: FONT.body,
    textAlign: "center",
    lineHeight: 20,
  },
  menuBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  menuCard: {
    position: "absolute",
    right: 14,
    minWidth: 200,
    backgroundColor: "#2A2A2E",
    borderRadius: 14,
    paddingVertical: 6,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  menuItemText: {
    color: LUMA.text,
    fontSize: 15,
    fontFamily: FONT.side,
  },
});
