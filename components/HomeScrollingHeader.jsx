import { useEffect, useState } from "react";
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useNotificationBadge } from "@/context/NotificationBadgeContext";
import { useAppearance } from "@/context/AppearanceContext";
import AvatarRoleBadge from "@/components/AvatarRoleBadge";
import { fonts } from "@/constants/typography";
import { BACK_TO_HOME } from "@/lib/navigationBack";

function HeaderGlass({ isDark, style, children }) {
  const fill = isDark ? "rgba(48,48,54,0.92)" : "rgba(255,255,255,0.78)";
  const border = isDark ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.1)";
  const blurTint = isDark ? "dark" : "light";
  const blurIntensity = Platform.OS === "ios" ? (isDark ? 36 : 40) : isDark ? 70 : 40;
  const highlight = isDark ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.35)";
  const radius = style?.borderRadius ?? 21;

  return (
    <View style={[{ overflow: "hidden", backgroundColor: fill }, style]}>
      <BlurView
        intensity={blurIntensity}
        tint={blurTint}
        style={StyleSheet.absoluteFillObject}
        {...(Platform.OS === "android"
          ? { experimentalBlurMethod: "dimezisBlurView" }
          : {})}
      />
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

  return (
    <View style={[styles.row, { paddingTop: Math.max(insets.top, 12) + 8 }]}>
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
            size={18}
            bordered
            style={{ right: -2, bottom: -2 }}
          />
        </View>

        <View>
          <Text
            style={{
              color: isDark ? "#A1A1AA" : "#9CA3AF",
              fontFamily: fonts.oswaldBold,
              fontSize: 22,
              lineHeight: 26,
              marginBottom: -2,
              // Fake heavier weight — Oswald tops out at 700
              textShadowColor: isDark ? "#A1A1AA" : "#9CA3AF",
              textShadowOffset: { width: 0.55, height: 0 },
              textShadowRadius: 0.2,
            }}
          >
            Welcome!
          </Text>
          <Text
            style={{
              color: isDark ? "#F5F5F7" : "#4B5563",
              fontFamily: fonts.jakartaBold,
              fontSize: 15,
              lineHeight: 18,
            }}
          >
            {backendUser?.username ||
              backendUser?.fullname ||
              backendUser?.email ||
              "User"}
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
    zIndex: 2,
  },
  profileTap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },
  avatarWrap: { width: 46, height: 46 },
  avatar: { width: 46, height: 46, borderRadius: 23 },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  actionShadow: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
    elevation: 8,
  },
});
