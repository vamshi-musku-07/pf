import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { fonts } from "@/constants/typography";
import { buildNotificationsFeed } from "@/lib/notificationsFeed";
import {
  readNotificationsCache,
  writeNotificationsCache,
  isNotificationsCacheFresh,
} from "@/lib/notificationsFeedCache";
import { refreshNotificationBadge } from "@/lib/notificationBadge";
import {
  resolveNotificationOnDismiss,
  resolveNotificationOnOpen,
} from "@/lib/notificationActions";
import {
  clearAllNotifications,
  filterNotificationsByStore,
  getNotificationUserId,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/notificationsStore";
import { getBackLabel, getBackToParam, goBackTo, BACK_TO_HOME } from "@/lib/navigationBack";
import { openTeamInvitation } from "@/lib/openTeamInvitation";

const FONT = {
  heading: fonts.oswaldBold,
  side: fonts.semiBold,
  sideBold: fonts.bold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
};

const EMPTY_ART = require("@/assets/images/events/notifications-empty.png");
const SPARKLE = require("@/assets/images/events/notifications-sparkle.png");
const LIME = "#9AEA62";

const formatRelative = (dateValue) => {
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
};

const groupLabel = (dateValue) => {
  const t = new Date(dateValue).getTime();
  if (Number.isNaN(t)) return "Earlier";
  const days = (Date.now() - t) / 86400000;
  if (days < 1) return "Today";
  if (days < 7) return "This week";
  if (days < 31) return "This month";
  return "Earlier";
};

/** Notification card backgrounds: white (light theme) / gray (dark theme). */
const NOTIF_CARD_LIGHT = "#FFFFFF";
const NOTIF_CARD_DARK = "#2A2A2E";

function NotifRow({ item, unread, onPress, T, isDark }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={[
        styles.row,
        {
          backgroundColor: isDark ? NOTIF_CARD_DARK : NOTIF_CARD_LIGHT,
          borderColor: isDark ? "#3A3A40" : "#E5E7EB",
        },
      ]}
    >
      <View
        style={[
          styles.thumb,
          styles.thumbFallback,
          { backgroundColor: item.iconBg || (isDark ? T.surfaceAlt : "#E8E8EA") },
        ]}
      >
        <Ionicons
          name={item.icon || "notifications-outline"}
          size={22}
          color={item.iconColor || (isDark ? "#A1A1AA" : "#6B7280")}
        />
      </View>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={styles.message} numberOfLines={3}>
          <Text style={{ color: T.text, fontFamily: FONT.sideBold, fontSize: 14, lineHeight: 20 }}>
            {item.title}
          </Text>
          {item.body ? (
            <Text
              style={{
                color: isDark ? "#D4D4D8" : T.textDim,
                fontFamily: FONT.body,
                fontSize: 14,
                lineHeight: 20,
              }}
            >
              {`\n${item.body}`}
            </Text>
          ) : null}
        </Text>
        {item.time ? (
          <Text style={[styles.time, { color: T.textMuted }]}>
            {formatRelative(item.time)}
          </Text>
        ) : null}
      </View>
      {unread ? <View style={styles.unreadDot} /> : <View style={{ width: 8 }} />}
    </TouchableOpacity>
  );
}

function SkeletonRows({ T, isDark }) {
  return (
    <View style={{ paddingTop: 8 }}>
      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          style={[
            styles.row,
            {
              backgroundColor: isDark ? NOTIF_CARD_DARK : NOTIF_CARD_LIGHT,
              borderColor: isDark ? "#3A3A40" : "#E5E7EB",
            },
          ]}
        >
          <View
            style={[
              styles.thumb,
              { backgroundColor: isDark ? T.surfaceAlt : "#E5E7EB" },
            ]}
          />
          <View style={{ flex: 1, gap: 8 }}>
            <View
              style={{
                height: 14,
                width: "55%",
                borderRadius: 7,
                backgroundColor: isDark ? T.surfaceAlt : "#E5E7EB",
              }}
            />
            <View
              style={{
                height: 12,
                width: "82%",
                borderRadius: 6,
                backgroundColor: isDark ? T.surfaceAlt : "#E5E7EB",
              }}
            />
            <View
              style={{
                height: 10,
                width: "28%",
                borderRadius: 5,
                backgroundColor: isDark ? T.surfaceAlt : "#E5E7EB",
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

export default function NotificationsPage() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const backTo = getBackToParam(params);
  const backLabel = getBackLabel(backTo);
  const { backendUser } = useBackendAuth();
  const { isDark } = useAppearance();
  const T = useMemo(() => getAppTheme(isDark), [isDark]);
  const userId = getNotificationUserId(backendUser);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const notificationsRef = useRef([]);

  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  const applyFeed = useCallback(
    async (feed) => {
      const filtered = await filterNotificationsByStore(feed, userId);
      setNotifications(filtered.notifications);
      setUnreadCount(filtered.unreadCount);
      return filtered;
    },
    [userId],
  );

  const refreshFromNetwork = useCallback(async () => {
    const feed = await buildNotificationsFeed(backendUser);
    await writeNotificationsCache(userId, feed);
    await applyFeed(feed);
    refreshNotificationBadge();
  }, [backendUser, userId, applyFeed]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const cached = await readNotificationsCache(userId);
      if (!cancelled && Array.isArray(cached)) {
        await applyFeed(cached);
        setLoading(false);
      }

      try {
        if (!isNotificationsCacheFresh(userId) || !cached) {
          await refreshFromNetwork();
        }
      } catch {
        // keep cached view on transient failure
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, applyFeed, refreshFromNetwork]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        void (async () => {
          const ids = notificationsRef.current.map((n) => n.id);
          if (!ids.length || !userId) return;
          await markAllNotificationsRead(ids, userId);
          refreshNotificationBadge();
        })();
      };
    }, [userId]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshFromNetwork();
    } finally {
      setRefreshing(false);
    }
  };

  const handleOpenNotification = async (item) => {
    await markNotificationRead(item.id, userId);
    await resolveNotificationOnOpen(item, userId);
    setNotifications((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n)),
    );
    setUnreadCount((c) => Math.max(0, c - (item.isRead ? 0 : 1)));
    refreshNotificationBadge();

    if (item.type === "invitation") {
      try {
        await openTeamInvitation(router, item.params || {}, { backTo: "/notifications" });
      } catch (err) {
        Alert.alert(
          "Invitation",
          err?.message || "Could not open this team invitation.",
        );
      }
      return;
    }

    if (item.route === "/team/[teamId]") {
      router.push({
        pathname: item.route,
        params: { ...(item.params || {}), backTo: "/notifications" },
      });
      return;
    }
    if (item.route === "/tricount") {
      router.push({
        pathname: item.route,
        params: { ...(item.params || {}), backTo: "/notifications" },
      });
      return;
    }
    const postId = item.params?.postId || item.postId;
    if (item.type === "community" || item.route === "/post/[postId]" || postId) {
      if (postId) {
        try {
          router.push({
            pathname: "/post/[postId]",
            params: { postId: String(postId), backTo: "/notifications" },
          });
        } catch {
          router.push(`/post/${postId}`);
        }
        return;
      }
      router.push({ pathname: "/(tabs)/posts", params: { backTo: "/notifications" } });
      return;
    }
    if (item.route) {
      router.push({
        pathname: item.route,
        params: { ...(item.params || {}), backTo: "/notifications" },
      });
    }
  };

  const handleMarkAllRead = async () => {
    setMenuOpen(false);
    const ids = notifications.map((n) => n.id);
    if (!ids.length) return;
    await markAllNotificationsRead(ids, userId);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    refreshNotificationBadge();
  };

  const handleClearAll = async () => {
    setMenuOpen(false);
    if (!notifications.length) return;
    await Promise.all(
      notifications.map((item) => resolveNotificationOnDismiss(item, userId)),
    );
    const ids = notifications.map((n) => n.id);
    await clearAllNotifications(ids, userId);
    setNotifications([]);
    setUnreadCount(0);
    refreshNotificationBadge();
  };

  const sections = useMemo(() => {
    const map = new Map();
    notifications.forEach((it) => {
      const label = groupLabel(it.time || it.createdAt);
      if (!map.has(label)) map.set(label, []);
      map.get(label).push(it);
    });
    const order = ["Today", "This week", "This month", "Earlier"];
    return order
      .filter((k) => map.has(k))
      .map((title) => ({ title, data: map.get(title) }));
  }, [notifications]);

  const isEmpty = !loading && notifications.length === 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: T.bg }]} edges={["top"]}>
      <StatusBar barStyle={T.statusBar} />

      <TouchableOpacity
        onPress={() => goBackTo(router, backTo, BACK_TO_HOME)}
        style={styles.backRow}
        activeOpacity={0.7}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Ionicons name="chevron-back" size={22} color={T.text} />
        <Text style={[styles.backLabel, { color: T.text }]}>{backLabel}</Text>
      </TouchableOpacity>

      <View style={styles.headerRow}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", flex: 1 }}>
          <Text style={[styles.pageTitle, { color: T.text }]}>Notifications</Text>
          <Image
            source={SPARKLE}
            style={styles.sparkle}
            resizeMode="contain"
          />
        </View>

        <TouchableOpacity
          onPress={() => setMenuOpen(true)}
          activeOpacity={0.85}
          style={[
            styles.moreBtn,
            { backgroundColor: isDark ? "#2A2A2E" : "#E5E7EB" },
          ]}
          hitSlop={8}
        >
          <Ionicons name="ellipsis-horizontal" size={18} color={T.text} />
        </TouchableOpacity>
      </View>

      {loading && notifications.length === 0 ? (
        <SkeletonRows T={T} isDark={isDark} />
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingBottom: 28,
            flexGrow: isEmpty ? 1 : undefined,
          }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[T.refresh]}
              tintColor={T.refresh}
            />
          }
        >
          {isEmpty ? (
            <View style={styles.emptyWrap}>
              <Image source={EMPTY_ART} style={styles.emptyArt} resizeMode="contain" />
              <Text style={[styles.emptyTitle, { color: T.text }]}>
                No notifications yet
              </Text>
              <Text style={[styles.emptyBody, { color: T.textDim }]}>
                Invites, messages, and updates about your teams will show up here.
              </Text>
            </View>
          ) : (
            sections.map((section) => (
              <View key={section.title} style={{ marginTop: 18 }}>
                <Text style={[styles.sectionLabel, { color: T.text }]}>
                  {section.title}
                </Text>
                {section.data.map((item) => (
                  <NotifRow
                    key={item.id}
                    item={item}
                    unread={!item.isRead}
                    onPress={() => handleOpenNotification(item)}
                    T={T}
                    isDark={isDark}
                  />
                ))}
              </View>
            ))
          )}
        </ScrollView>
      )}

      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable style={styles.menuBackdrop} onPress={() => setMenuOpen(false)}>
          <View
            style={[
              styles.menuCard,
              {
                top: Math.max(insets.top, 8) + 88,
                backgroundColor: isDark ? "#2A2A2E" : "#FFFFFF",
                borderColor: T.border,
              },
            ]}
          >
            <TouchableOpacity
              onPress={handleMarkAllRead}
              activeOpacity={0.85}
              style={styles.menuItem}
              disabled={!notifications.length || unreadCount === 0}
            >
              <Ionicons name="checkmark-done-outline" size={18} color={T.text} />
              <Text style={[styles.menuItemText, { color: T.text }]}>
                Mark all as read
              </Text>
            </TouchableOpacity>
            <View style={[styles.menuDivider, { backgroundColor: T.borderSubtle }]} />
            <TouchableOpacity
              onPress={handleClearAll}
              activeOpacity={0.85}
              style={styles.menuItem}
              disabled={!notifications.length}
            >
              <Ionicons name="trash-outline" size={18} color="#EF4444" />
              <Text style={[styles.menuItemText, { color: "#EF4444" }]}>Clear all</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 4,
    gap: 2,
  },
  backLabel: {
    fontSize: 16,
    fontFamily: FONT.side,
  },
  headerRow: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  pageTitle: {
    fontSize: 28,
    fontFamily: FONT.heading,
    letterSpacing: 0.2,
  },
  sparkle: {
    width: 22,
    height: 22,
    marginLeft: 4,
    marginTop: 2,
  },
  moreBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionLabel: {
    fontSize: 15,
    fontFamily: FONT.sideBold,
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
  },
  thumbFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: FONT.body,
  },
  time: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: FONT.body,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: LIME,
  },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 36,
    paddingBottom: 40,
    minHeight: 420,
  },
  emptyArt: {
    width: 220,
    height: 220,
    marginBottom: 18,
  },
  emptyTitle: {
    fontSize: 20,
    fontFamily: FONT.heading,
    textAlign: "center",
    marginBottom: 8,
    letterSpacing: 0.2,
  },
  emptyBody: {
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
    borderRadius: 14,
    paddingVertical: 6,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.25,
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
    fontSize: 15,
    fontFamily: FONT.side,
  },
  menuDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 12,
  },
});
