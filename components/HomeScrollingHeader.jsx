import { useCallback, useEffect, useState } from "react";
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather, Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { Image as ExpoImage } from "expo-image";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useFocusEffect, useRouter } from "expo-router";
import { useInvitations } from "@/hooks/useInvitations";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useNotificationBadge } from "@/context/NotificationBadgeContext";
import { useAppearance } from "@/context/AppearanceContext";
import AvatarRoleBadge from "@/components/AvatarRoleBadge";
import HomeSearchOverlay from "@/components/HomeSearchOverlay";
import { fonts } from "@/constants/typography";
import { BACK_TO_HOME } from "@/lib/navigationBack";
import { userDisplayName } from "@/lib/userDisplayName";

const HOME_RECENT_SEARCH_KEY = "home_search_recent_v1";
const FLASH_BOT_GIF = require("../assets/videos/bot2.gif");
const HELP_LINES = [
  "Need help? Ask me",
  "Find a game nearby?",
  "Book a court fast",
  "Hey! Wanna play?",
  "Ask me anything",
];

function HeaderGlass({ isDark, style, children }) {
  // Opaque-enough fills look like glass without BlurView (Android BlurView was tanking Home FPS).
  const fill = isDark ? "rgba(48,48,54,0.96)" : "rgba(255,255,255,0.92)";
  const border = isDark ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.1)";
  const highlight = isDark ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.35)";
  const radius = style?.borderRadius ?? 21;

  return (
    <View style={[{ overflow: "hidden", backgroundColor: fill }, style]}>
      {Platform.OS === "ios" ? (
        <BlurView
          intensity={isDark ? 36 : 40}
          tint={isDark ? "dark" : "light"}
          style={StyleSheet.absoluteFillObject}
        />
      ) : null}
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: "45%",
          backgroundColor: highlight,
        }}
      />
      {children}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFillObject,
          {
            borderRadius: radius,
            borderWidth: 1,
            borderColor: border,
          },
        ]}
      />
    </View>
  );
}

/**
 * Home top bar (profile + notifications + scan) that scrolls with the page.
 */
export default function HomeScrollingHeader() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { backendUser, updateBackendUser } = useBackendAuth();
  const { isDark } = useAppearance();
  const { unreadCount: notifCount } = useNotificationBadge();
  const [localRoleId, setLocalRoleId] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState([]);
  const { invitations, fetchInvitations } = useInvitations();

  // Shared 15 s cache in useInvitations keeps this from adding requests on every focus.
  useFocusEffect(
    useCallback(() => {
      fetchInvitations().catch(() => {});
    }, [fetchInvitations]),
  );

  const pendingInvites = invitations.filter(
    (inv) =>
      !inv.isAccepted &&
      !inv.isExpired &&
      !inv.isRevoked &&
      !inv.isRemoved &&
      !inv.teamDeleted &&
      inv.isActive !== false,
  ).length;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (backendUser?.profileRole) {
        if (!cancelled) setLocalRoleId(backendUser.profileRole);
        return;
      }
      try {
        const { loadSelectedRoleIds } = await import("@/lib/roleBadges");
        const { updateProfileFieldAPI } = await import("@/services/ProfileApi");
        const ids = await loadSelectedRoleIds();
        const role = ids[0] || null;
        if (cancelled) return;
        setLocalRoleId(role);
        if (role && backendUser) {
          await updateProfileFieldAPI("profileRole", role);
          await updateBackendUser({ ...backendUser, profileRole: role });
        }
      } catch {
        if (!cancelled) setLocalRoleId(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [backendUser?.profileRole, backendUser?._id || backendUser?.id, backendUser, updateBackendUser]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(HOME_RECENT_SEARCH_KEY);
        if (cancelled || !raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecentSearches(parsed.slice(0, 12));
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistRecent = useCallback(async (next) => {
    const list = (next || []).slice(0, 12);
    setRecentSearches(list);
    try {
      await AsyncStorage.setItem(HOME_RECENT_SEARCH_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
  }, []);

  const pushRecent = useCallback(
    ({ query, tab }) => {
      const q = String(query || "").trim();
      if (!q) return;
      const entry = { query: q, tab: tab || "teams" };
      persistRecent([
        entry,
        ...recentSearches.filter((r) => {
          const rq = typeof r === "string" ? r : r?.query;
          return rq !== q;
        }),
      ]);
    },
    [persistRecent, recentSearches],
  );

  const handleSearchSubmit = useCallback(
    ({ tab, query }) => {
      setSearchOpen(false);
      if (query) pushRecent({ query, tab });
      if (tab === "courts") {
        router.push({
          pathname: "/courts",
          params: {
            backTo: BACK_TO_HOME,
            tab: "search",
            q: query || "",
          },
        });
        return;
      }
      router.push({
        pathname: "/(tabs)/teams",
        params: {
          search: query || "",
        },
      });
    },
    [pushRecent, router],
  );

  const handleSelectTeam = useCallback(
    (team) => {
      const id = team?._id || team?.id;
      if (!id) return;
      setSearchOpen(false);
      if (team?.teamName) pushRecent({ query: team.teamName, tab: "teams" });
      router.push({
        pathname: `/team/${id}`,
        params: { backTo: BACK_TO_HOME },
      });
    },
    [pushRecent, router],
  );

  const handleSelectCourt = useCallback(
    (venue) => {
      setSearchOpen(false);
      const name = venue?.name || "";
      const id = venue?.id != null ? String(venue.id) : "";
      if (name) pushRecent({ query: name, tab: "courts" });
      if (!id) {
        router.push({
          pathname: "/courts",
          params: { backTo: BACK_TO_HOME, tab: "search", q: name },
        });
        return;
      }
      router.push({
        pathname: "/courts",
        params: {
          backTo: BACK_TO_HOME,
          venueId: id,
        },
      });
    },
    [pushRecent, router],
  );

  // Cycle short callout lines every few seconds
  const [helpIdx, setHelpIdx] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      setHelpIdx((i) => (i + 1) % HELP_LINES.length);
    }, 3400);
    return () => clearInterval(id);
  }, []);

  // Gentle float so the bubble feels like it's calling out to the user
  const bobY = useSharedValue(0);
  useEffect(() => {
    bobY.value = withRepeat(
      withSequence(
        withTiming(-3, { duration: 900, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: 900, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(bobY);
  }, [bobY]);
  const helpBob = useAnimatedStyle(() => ({ transform: [{ translateY: bobY.value }] }));

  const displayName = userDisplayName(backendUser);
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const shoutColor = isDark ? "#F5F5F7" : "#0A0A0A";
  const softColor = isDark ? "#C4C4CC" : "#3F3F46";

  return (
    <View style={[styles.wrap, { paddingTop: Math.max(insets.top, 12) + 6 }]}>
      <View style={styles.row}>
        <TouchableOpacity
          onPress={() => router.navigate("/(tabs)/settings")}
          activeOpacity={0.7}
          style={styles.profileTap}
        >
          <View style={styles.avatarWrap}>
            <Image
              source={
                backendUser?.profileImage
                  ? { uri: backendUser.profileImage }
                  : require("../assets/images/default_profile.webp")
              }
              style={styles.avatar}
            />
            <AvatarRoleBadge
              roleId={backendUser?.profileRole || localRoleId}
              size={16}
              bordered
              style={{ right: -2, bottom: -2 }}
            />
          </View>
          <View style={styles.greetingCol}>
            <Text
              numberOfLines={1}
              style={{
                color: isDark ? "#E8E8EA" : "#1F2937",
                fontFamily: fonts.oswaldBold,
                fontSize: 18,
                lineHeight: 22,
              }}
            >
              {greeting}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                color: isDark ? "#A1A1AA" : "#6B7280",
                fontFamily: fonts.medium,
                fontSize: 13,
                lineHeight: 16,
                maxWidth: 160,
              }}
            >
              {displayName}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.actions}>
          <TouchableOpacity
            onPress={() => {
              router.push({ pathname: "/notifications", params: { backTo: BACK_TO_HOME } });
            }}
            activeOpacity={0.75}
            style={[
              styles.actionShadow,
              { shadowOpacity: isDark ? 0.5 : 0.2 },
            ]}
          >
            <HeaderGlass
              isDark={isDark}
              style={{
                height: 42,
                minWidth: 42,
                borderRadius: 21,
                paddingHorizontal: notifCount > 0 ? 14 : 0,
                width: notifCount > 0 ? undefined : 42,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <Ionicons
                name="notifications-outline"
                size={20}
                color={isDark ? "#FFFFFF" : "#111827"}
              />
              {notifCount > 0 ? (
                <Text
                  style={{
                    color: isDark ? "#FFFFFF" : "#111827",
                    fontSize: 15,
                    fontFamily: fonts.semiBold,
                    fontWeight: "600",
                    includeFontPadding: false,
                  }}
                >
                  {notifCount > 99 ? "99+" : notifCount}
                </Text>
              ) : null}
            </HeaderGlass>
          </TouchableOpacity>

          {/* Scan — temporarily hidden
          <TouchableOpacity
            onPress={() => {
              router.push({ pathname: "/team-scan", params: { backTo: BACK_TO_HOME } });
            }}
            activeOpacity={0.75}
            style={[
              styles.actionShadow,
              { shadowOpacity: isDark ? 0.5 : 0.2 },
            ]}
          >
            <HeaderGlass
              isDark={isDark}
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons
                name="scan-outline"
                size={20}
                color={isDark ? "#FFFFFF" : "#111827"}
              />
            </HeaderGlass>
          </TouchableOpacity>
          */}

          <TouchableOpacity
            onPress={() => router.navigate("/(tabs)/invitations")}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={
              pendingInvites > 0 ? `Invitations, ${pendingInvites} pending` : "Invitations"
            }
            style={[
              styles.actionShadow,
              { shadowOpacity: isDark ? 0.5 : 0.2 },
            ]}
          >
            <HeaderGlass
              isDark={isDark}
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons
                name="mail-open-outline"
                size={20}
                color={isDark ? "#FFFFFF" : "#111827"}
              />
            </HeaderGlass>
            {pendingInvites > 0 ? (
              <View style={styles.inviteBadge} pointerEvents="none">
                <Text style={styles.inviteBadgeText}>
                  {pendingInvites > 9 ? "9+" : pendingInvites}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push("/flash-ai")}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Ask Flash AI"
            style={[
              styles.actionShadow,
              { shadowOpacity: isDark ? 0.5 : 0.2 },
            ]}
          >
            <HeaderGlass
              isDark={isDark}
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ExpoImage
                source={FLASH_BOT_GIF}
                style={{ width: 42, height: 42 }}
                contentFit="cover"
                accessible={false}
                pointerEvents="none"
              />
            </HeaderGlass>
          </TouchableOpacity>
        </View>
      </View>

      {/* Flash AI speech bubble: small, bobbing, points at the bot button above */}
      <Animated.View style={[styles.helpWrap, helpBob]} pointerEvents="box-none">
        <TouchableOpacity
          onPress={() => router.push("/flash-ai")}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Need help? Ask Flash AI"
          style={[styles.helpBubble, { backgroundColor: isDark ? "#F5F5F7" : "#0A0A0D" }]}
        >
          <View
            pointerEvents="none"
            style={[styles.helpTail, { backgroundColor: isDark ? "#F5F5F7" : "#0A0A0D" }]}
          />
          <Text style={[styles.helpText, { color: isDark ? "#0A0A0D" : "#FFFFFF" }]}>
            {HELP_LINES[helpIdx]}
          </Text>
        </TouchableOpacity>
      </Animated.View>

      {/* Poster lockup: stadium shout (Bebas) + editorial italic (Instrument Serif) */}
      <View style={styles.headline}>
        <Text style={[styles.eyebrow, { color: softColor }]}>NO SIDELINES</Text>
        <Text style={[styles.shout, { color: shoutColor }]}>{`DON'T WATCH.`}</Text>
        <View style={styles.softRow}>
          <View style={styles.tapeWrap}>
            <View style={styles.tape} />
            <Text style={styles.tapeText}>play</Text>
          </View>
          <Text style={[styles.softTail, { color: softColor }]}> it loud.</Text>
        </View>
      </View>

      <HomeSearchOverlay
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        recentSearches={recentSearches}
        onSubmit={handleSearchSubmit}
        onSelectTeam={handleSelectTeam}
        onSelectCourt={handleSelectCourt}
        onBrowseTeams={() => {
          setSearchOpen(false);
          router.push("/(tabs)/teams");
        }}
        onBrowseCourts={() => {
          setSearchOpen(false);
          router.push({ pathname: "/courts", params: { backTo: BACK_TO_HOME } });
        }}
        onRemoveRecent={(item) => {
          const label = typeof item === "string" ? item : item?.query;
          persistRecent(
            recentSearches.filter((r) => {
              const q = typeof r === "string" ? r : r?.query;
              return q !== label;
            }),
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingBottom: 8,
    zIndex: 2,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  profileTap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },
  greetingCol: {
    flexShrink: 1,
    justifyContent: "center",
  },
  avatarWrap: { width: 40, height: 40 },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  actionShadow: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 0,
  },
  inviteBadge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: "#9AEA62",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#081126",
  },
  inviteBadgeText: {
    color: "#081126",
    fontSize: 10,
    fontFamily: fonts.bold,
    includeFontPadding: false,
  },
  headline: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  eyebrow: {
    fontFamily: fonts.oswaldSemiBold,
    fontSize: 11,
    letterSpacing: 3.2,
    marginBottom: 6,
  },
  shout: {
    fontFamily: fonts.jakarta,
    fontSize: 42,
    lineHeight: 46,
    letterSpacing: -1,
    marginBottom: 12,
  },
  softRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    marginTop: 2,
    marginLeft: 2,
  },
  tapeWrap: {
    position: "relative",
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  tape: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#9AEA62",
    borderRadius: 3,
    transform: [{ rotate: "-3deg" }, { skewX: "-8deg" }],
  },
  tapeText: {
    fontFamily: fonts.serifItalic,
    fontSize: 34,
    lineHeight: 38,
    color: "#081126",
    zIndex: 1,
  },
  softTail: {
    fontFamily: fonts.serifItalic,
    fontSize: 30,
    lineHeight: 36,
    marginBottom: 1,
  },
  helpWrap: {
    alignItems: "flex-end",
    paddingRight: 16,
    marginTop: -4,
    marginBottom: 10,
  },
  helpBubble: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  helpTail: {
    position: "absolute",
    top: -4,
    right: 16,
    width: 9,
    height: 9,
    transform: [{ rotate: "45deg" }],
  },
  helpText: {
    fontFamily: fonts.jakartaSemiBold,
    fontSize: 12,
    lineHeight: 16,
  },
});
