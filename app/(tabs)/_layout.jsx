import { tabs } from "@/constants/data";
import { components } from "@/constants/theme";
import { useAppearance } from "@/context/AppearanceContext";
import { Ionicons } from "@expo/vector-icons";
import { Tabs, useRouter, useFocusEffect, usePathname } from "expo-router";
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HomeScrollProvider } from "@/context/HomeScrollContext";
import { HomeHeroAccentProvider } from "@/context/HomeHeroAccentContext";
import { useNotificationBadge } from "@/context/NotificationBadgeContext";
import { BACK_TO_HOME } from "@/lib/navigationBack";

import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BlurView } from "expo-blur";
import { Image as ExpoImage } from "expo-image";
import FlashAINudgeBubble from "@/components/FlashAINudgeBubble";
import { useFlashAIState } from "@/lib/flashAISession";
import { useBackendAuth } from "@/context/BackendAuthContext";

const tabBar = components.tabBar;
/** Pill taller than the lime circle so ends stay dark (circle never fills the capsule tips). */
const TAB_PILL_HEIGHT = 68;
const TAB_PILL_RADIUS = 999;
const TAB_SELECT_SIZE = 48;
/** Small inset so the lime disc stays off the rounded capsule tips */
const TAB_TIP_INSET = 6;
const TAB_SIDE_INSET = 12;
const TAB_LIME = "#9AEA62";
/** Tabs that must never appear in the pill (CreateTeam etc.) — don't rely on href alone */
const HIDDEN_TAB_NAMES = new Set(
  tabs.filter((t) => t.hideFromBar).map((t) => t.name),
);

function tabBarGlass(isDark) {
  if (isDark) {
    return {
      // SaaS dark charcoal glass — not whitish
      // Android: more opaque (no BlurView); iOS can stay lighter + blur
      fill: Platform.OS === "ios" ? "rgba(28,28,32,0.78)" : "rgba(28,28,32,0.97)",
      border: "rgba(255,255,255,0.12)",
      blurTint: "dark",
      blurIntensity: 48,
      highlight: "rgba(255,255,255,0.04)",
    };
  }
  return {
    // Same dark pill as dark theme — just a bit more see-through in light mode
    fill: Platform.OS === "ios" ? "rgba(22,22,24,0.52)" : "rgba(22,22,24,0.94)",
    border: "rgba(255,255,255,0.16)",
    blurTint: "dark",
    blurIntensity: 40,
    highlight: "rgba(255,255,255,0.05)",
  };
}

function GlassSurface({ style, isDark, children, showBorder = true, elevated = false }) {
  const base = tabBarGlass(isDark);
  const glass = elevated
    ? isDark
      ? {
          // Header chips — more opaque so they don't vanish into #121214
          fill: "rgba(48,48,54,0.92)",
          border: "rgba(255,255,255,0.28)",
          blurTint: "dark",
          blurIntensity: Platform.OS === "ios" ? 36 : 70,
          highlight: "rgba(255,255,255,0.1)",
        }
      : {
          fill: "rgba(255,255,255,0.78)",
          border: "rgba(0,0,0,0.1)",
          blurTint: "light",
          blurIntensity: 40,
          highlight: "rgba(255,255,255,0.35)",
        }
    : base;
  const radius = style?.borderRadius ?? TAB_PILL_RADIUS;
  return (
    <View style={[{ overflow: "hidden", backgroundColor: glass.fill }, style]}>
      {/* Blur only on iOS — Android BlurView without blurTarget is a no-op and burns GPU */}
      {Platform.OS === "ios" ? (
        <BlurView
          intensity={glass.blurIntensity}
          tint={glass.blurTint}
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
          backgroundColor: glass.highlight,
        }}
      />
      {children}
      {showBorder ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFillObject,
            {
              borderRadius: radius,
              borderWidth: elevated ? 1 : StyleSheet.hairlineWidth * 2,
              borderColor: glass.border,
            },
          ]}
        />
      ) : null}
    </View>
  );
}

const BOT_GIF = require("../../assets/videos/bot2.gif");

/** Right-side circle: looping Flash AI bot. Opens the Flash AI voice screen. */
function BotVideoButton({ onPress, isDark, highlight = false }) {
  const size = TAB_PILL_HEIGHT;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!highlight) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [highlight, pulse]);

  return (
    <View style={{ width: size, height: size }}>
      {highlight ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 1.5,
            borderColor: "rgba(255,255,255,0.55)",
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }],
          }}
        />
      ) : null}
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Open Flash AI assistant"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.22,
        shadowRadius: 12,
        elevation: 12,
      }}
    >
      <GlassSurface
        isDark={isDark}
        showBorder
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ExpoImage
          source={BOT_GIF}
          style={{ width: size, height: size }}
          contentFit="cover"
          accessible={false}
          pointerEvents="none"
        />
      </GlassSurface>
    </TouchableOpacity>
    </View>
  );
}

/** Smooth decelerate — soft landings, no harsh snap. */
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_OUT_SOFT = Easing.bezier(0.22, 1, 0.36, 1);

/**
 * Entrance: pill lands → icons stacked under first → staggered fan-out → + settles in.
 */
function FloatingPillTabBar({
  state,
  descriptors,
  navigation,
  bottomInset = 20,
  onSidePress,
  onCreatePress,
  createActive = false,
  isDark = true,
  renderTabIcon,
  botHighlight = false,
}) {
  const visibleRoutes = state.routes.filter((route) => {
    if (HIDDEN_TAB_NAMES.has(route.name)) return false;
    const opts = descriptors[route.key]?.options || {};
    return opts.href !== null;
  });

  // The + create button sits in the middle of the pill, between the tab icons.
  const createSlotIndex = Math.ceil(visibleRoutes.length / 2);
  const slots = [
    ...visibleRoutes.slice(0, createSlotIndex).map((route) => ({ kind: "route", route, key: route.key })),
    { kind: "create", key: "__create__" },
    ...visibleRoutes.slice(createSlotIndex).map((route) => ({ kind: "route", route, key: route.key })),
  ];

  const [trackW, setTrackW] = useState(0);
  const tabCount = slots.length;
  // Spread icons across the full pill width (no empty gutters left/right)
  const spread =
    trackW > 0 && tabCount > 1
      ? Math.max(0, trackW - TAB_TIP_INSET * 2 - TAB_SELECT_SIZE) / (tabCount - 1)
      : 0;
  const STEP = spread;
  const originX = TAB_TIP_INSET;

  const pillOpacity = useRef(new Animated.Value(0)).current;
  const pillY = useRef(new Animated.Value(36)).current;
  const pillScale = useRef(new Animated.Value(0.96)).current;
  const createX = useRef(new Animated.Value(40)).current;
  const createOpacity = useRef(new Animated.Value(0)).current;
  const createScale = useRef(new Animated.Value(0.55)).current;
  const indicatorX = useRef(new Animated.Value(0)).current;
  const played = useRef(false);
  const settled = useRef(false);
  const indicatorReady = useRef(false);

  const focusedRoute = state.routes[state.index];
  const focusedKey = focusedRoute?.key;
  const focusedVisibleIndex = slots.findIndex((s) => s.kind === "route" && s.route.key === focusedKey);
  const focusedIsHiddenTab = HIDDEN_TAB_NAMES.has(focusedRoute?.name);
  /** No lime disc on CreateTeam / Invitations / other off-pill screens */
  const showSelection = focusedVisibleIndex >= 0 && !focusedIsHiddenTab;
  const selectionIndex = showSelection ? focusedVisibleIndex : 0;

  // Per-icon motion — stagger makes the fan feel organic, not mechanical
  const iconMotion = useMemo(
    () =>
      Array.from({ length: slots.length }, (_, index) => ({
        progress: new Animated.Value(0),
        opacity: new Animated.Value(index === 0 ? 1 : 0),
        scale: new Animated.Value(index === 0 ? 1 : 0.72),
      })),
    [slots.length],
  );

  /** Fail-safe: snap everything to the normal final dock if animation stalls/errors. */
  const settleToFinal = useCallback(() => {
    if (settled.current) return;
    settled.current = true;
    played.current = true;
    try {
      pillOpacity.stopAnimation?.();
      pillY.stopAnimation?.();
      pillScale.stopAnimation?.();
      createX.stopAnimation?.();
      createOpacity.stopAnimation?.();
      createScale.stopAnimation?.();
      iconMotion.forEach((anim) => {
        anim.progress.stopAnimation?.();
        anim.opacity.stopAnimation?.();
        anim.scale.stopAnimation?.();
        anim.progress.setValue(1);
        anim.opacity.setValue(1);
        anim.scale.setValue(1);
      });
      pillOpacity.setValue(1);
      pillY.setValue(0);
      pillScale.setValue(1);
      createX.setValue(0);
      createOpacity.setValue(1);
      createScale.setValue(1);
      const target = originX + selectionIndex * STEP;
      indicatorX.setValue(Number.isFinite(target) ? target : 0);
      indicatorReady.current = true;
    } catch {
      // ignore — values may already be final
    }
  }, [
    iconMotion,
    pillOpacity,
    pillY,
    pillScale,
    createX,
    createOpacity,
    createScale,
    indicatorX,
    originX,
    selectionIndex,
    STEP,
  ]);

  useEffect(() => {
    // Hard timeout — never leave icons stuck mid-entrance
    const failSafe = setTimeout(() => settleToFinal(), 2800);
    return () => clearTimeout(failSafe);
  }, [settleToFinal]);

  useEffect(() => {
    if (played.current || trackW <= 0 || !iconMotion.length) return;
    played.current = true;

    try {
      const fan = iconMotion.map((anim, index) =>
        Animated.sequence([
          Animated.delay(index === 0 ? 0 : 55 + index * 48),
          Animated.parallel([
            Animated.timing(anim.progress, {
              toValue: 1,
              duration: 720 + index * 40,
              easing: EASE_OUT,
              useNativeDriver: true,
            }),
            Animated.timing(anim.opacity, {
              toValue: 1,
              duration: 380,
              easing: EASE_OUT_SOFT,
              useNativeDriver: true,
            }),
            Animated.timing(anim.scale, {
              toValue: 1,
              duration: 560 + index * 30,
              easing: EASE_OUT,
              useNativeDriver: true,
            }),
          ]),
        ]),
      );

      Animated.sequence([
        Animated.parallel([
          Animated.timing(pillOpacity, {
            toValue: 1,
            duration: 420,
            easing: EASE_OUT_SOFT,
            useNativeDriver: true,
          }),
          Animated.timing(pillY, {
            toValue: 0,
            duration: 560,
            easing: EASE_OUT,
            useNativeDriver: true,
          }),
          Animated.timing(pillScale, {
            toValue: 1,
            duration: 560,
            easing: EASE_OUT,
            useNativeDriver: true,
          }),
        ]),
        Animated.delay(90),
        Animated.parallel(fan),
      ]).start(({ finished }) => {
        if (!finished) settleToFinal();
        else settled.current = true;
      });

      Animated.sequence([
        Animated.delay(420 + 90 + 55 + 180),
        Animated.parallel([
          Animated.timing(createX, {
            toValue: 0,
            duration: 620,
            easing: EASE_OUT,
            useNativeDriver: true,
          }),
          Animated.timing(createScale, {
            toValue: 1,
            duration: 620,
            easing: EASE_OUT,
            useNativeDriver: true,
          }),
          Animated.timing(createOpacity, {
            toValue: 1,
            duration: 400,
            easing: EASE_OUT_SOFT,
            useNativeDriver: true,
          }),
        ]),
      ]).start(({ finished }) => {
        if (!finished) settleToFinal();
      });
    } catch {
      settleToFinal();
    }
  }, [
    trackW,
    iconMotion,
    pillOpacity,
    pillY,
    pillScale,
    createX,
    createOpacity,
    createScale,
    settleToFinal,
  ]);

  // Sliding lime selection (only when a visible tab is focused)
  useEffect(() => {
    if (trackW <= 0 || !showSelection) return;
    const target = originX + selectionIndex * STEP;
    if (!indicatorReady.current) {
      indicatorX.setValue(target);
      indicatorReady.current = true;
      return;
    }
    try {
      // JS driver so overflow:hidden clips the disc (native transform can paint past the capsule tip on Android)
      Animated.timing(indicatorX, {
        toValue: target,
        duration: 260,
        easing: EASE_OUT_SOFT,
        useNativeDriver: false,
      }).start();
    } catch {
      indicatorX.setValue(target);
    }
  }, [selectionIndex, showSelection, originX, trackW, STEP, indicatorX]);

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: bottomInset,
        alignItems: "center",
      }}
    >
      <View
        style={{
          width: "100%",
          maxWidth: 480,
          paddingHorizontal: TAB_SIDE_INSET,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        }}
      >
        <Animated.View
          style={{
            flex: 1,
            borderRadius: TAB_PILL_RADIUS,
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: isDark ? 0.45 : 0.28,
            shadowRadius: 18,
            // Elevation lives on a non-clipping wrapper; clip happens on GlassSurface below
            elevation: 18,
            backgroundColor: "transparent",
            opacity: pillOpacity,
            transform: [{ translateY: pillY }, { scale: pillScale }],
          }}
        >
          <GlassSurface
            isDark={isDark}
            style={{
              height: TAB_PILL_HEIGHT,
              borderRadius: TAB_PILL_RADIUS,
              overflow: "hidden",
            }}
          >
            <View
              style={{
                flex: 1,
                height: TAB_PILL_HEIGHT,
                justifyContent: "center",
                overflow: "hidden",
                borderRadius: TAB_PILL_RADIUS,
              }}
              onLayout={(e) => {
                const w = e.nativeEvent.layout.width;
                if (w > 0 && Math.abs(w - trackW) > 1) setTrackW(w);
              }}
            >
              {/* Sliding selection disc — never rendered on CreateTeam */}
              {trackW > 0 && showSelection ? (
                <Animated.View
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    left: 0,
                    top: (TAB_PILL_HEIGHT - TAB_SELECT_SIZE) / 2,
                    width: TAB_SELECT_SIZE,
                    height: TAB_SELECT_SIZE,
                    borderRadius: TAB_SELECT_SIZE / 2,
                    backgroundColor: TAB_LIME,
                    zIndex: 0,
                    transform: [{ translateX: indicatorX }],
                  }}
                />
              ) : null}

              {slots.map((slot, index) => {
                const anim = iconMotion[index];
                const startX = originX;
                const endX = originX + index * STEP;
                const translateX =
                  trackW > 0 && anim
                    ? anim.progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: [startX, endX],
                      })
                    : endX;

                const slotStyle = {
                  position: "absolute",
                  left: 0,
                  top: (TAB_PILL_HEIGHT - TAB_SELECT_SIZE) / 2,
                  width: TAB_SELECT_SIZE,
                  height: TAB_SELECT_SIZE,
                  zIndex: 1 + (slots.length - index),
                  opacity: anim?.opacity ?? 1,
                  transform: [
                    { translateX },
                    { scale: anim?.scale ?? 1 },
                  ],
                };
                const pressableStyle = {
                  width: TAB_SELECT_SIZE,
                  height: TAB_SELECT_SIZE,
                  alignItems: "center",
                  justifyContent: "center",
                };

                if (slot.kind === "create") {
                  return (
                    <Animated.View key={slot.key} pointerEvents="box-none" style={slotStyle}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: createActive }}
                        accessibilityLabel="Create"
                        onPress={onCreatePress}
                        style={pressableStyle}
                      >
                        <Ionicons
                          name="add"
                          size={28}
                          color={createActive ? TAB_LIME : "#F5F5F7"}
                          style={{ transform: [{ rotate: createActive ? "45deg" : "0deg" }] }}
                        />
                      </Pressable>
                    </Animated.View>
                  );
                }

                const { route } = slot;
                const { options } = descriptors[route.key];
                const isFocused = route.key === focusedKey;
                const label =
                  options.tabBarAccessibilityLabel || options.title || route.name;
                const onPress = () => {
                  const event = navigation.emit({
                    type: "tabPress",
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!isFocused && !event.defaultPrevented) {
                    navigation.navigate(route.name, route.params);
                  }
                };

                return (
                  <Animated.View key={slot.key} pointerEvents="box-none" style={slotStyle}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={isFocused ? { selected: true } : {}}
                      accessibilityLabel={label}
                      onPress={onPress}
                      style={pressableStyle}
                    >
                      {renderTabIcon
                        ? renderTabIcon({ route, focused: isFocused })
                        : options.tabBarIcon?.({ focused: isFocused, color: "#fff", size: 24 })}
                    </Pressable>
                  </Animated.View>
                );
              })}
            </View>
          </GlassSurface>
        </Animated.View>

        <Animated.View
          style={{
            opacity: createOpacity,
            transform: [{ translateX: createX }, { scale: createScale }],
          }}
        >
          <BotVideoButton onPress={onSidePress} isDark={isDark} highlight={botHighlight} />
        </Animated.View>
      </View>
    </View>
  );
}

const CREATE_ACTIONS = [
  {
    key: "tournament",
    title: "Organise a tournament",
    subtitle: "Host leagues, knockouts & cups",
    icon: "trophy-outline",
    iconBg: "rgba(154,234,98,0.18)",
    iconColor: "#9AEA62",
  },
  {
    key: "team",
    title: "Create a team",
    subtitle: "Set up your squad & season",
    icon: "people-outline",
    iconBg: "rgba(96,165,250,0.18)",
    iconColor: "#60A5FA",
  },
  {
    key: "post",
    title: "Post",
    subtitle: "Share an update with the community",
    icon: "create-outline",
    iconBg: "rgba(251,191,36,0.18)",
    iconColor: "#FBBF24",
  },
];

function CreateActionMenu({ visible, bottomOffset, onClose, onSelect }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(14)).current;
  const scale = useRef(new Animated.Value(0.94)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.spring(translateY, { toValue: 0, friction: 8, tension: 120, useNativeDriver: true }),
        Animated.spring(scale, { toValue: 1, friction: 8, tension: 120, useNativeDriver: true }),
      ]).start();
      return;
    }
    opacity.setValue(0);
    translateY.setValue(14);
    scale.setValue(0.94);
  }, [visible, opacity, translateY, scale]);

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={{ flex: 1 }}>
        <Pressable
          onPress={onClose}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(8,17,38,0.45)",
          }}
        />
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: bottomOffset,
            alignItems: "center",
            opacity,
            transform: [{ translateY }, { scale }],
          }}
        >
          <View
            style={{
              width: 300,
              backgroundColor: "#111827",
              borderRadius: 20,
              paddingVertical: 8,
              paddingHorizontal: 8,
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.08)",
              shadowColor: "#000",
              shadowOffset: { width: 0, height: 10 },
              shadowOpacity: 0.35,
              shadowRadius: 20,
              elevation: 16,
            }}
          >
            {CREATE_ACTIONS.map((action, index) => (
              <TouchableOpacity
                key={action.key}
                activeOpacity={0.85}
                onPress={() => onSelect(action.key)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingVertical: 14,
                  paddingHorizontal: 12,
                  borderRadius: 14,
                  backgroundColor: "transparent",
                  marginTop: index === 0 ? 0 : 2,
                }}
              >
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 14,
                    backgroundColor: action.iconBg,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name={action.icon} size={22} color={action.iconColor} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#F8FAFC", fontSize: 15, fontWeight: "800", letterSpacing: -0.2 }}>
                    {action.title}
                  </Text>
                  <Text style={{ color: "#94A3B8", fontSize: 12, fontWeight: "600", marginTop: 2 }}>
                    {action.subtitle}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#64748B" />
              </TouchableOpacity>
            ))}
          </View>
          <View
            style={{
              width: 16,
              height: 16,
              backgroundColor: "#111827",
              transform: [{ rotate: "45deg" }],
              marginTop: -8,
              borderRightWidth: 1,
              borderBottomWidth: 1,
              borderColor: "rgba(255,255,255,0.08)",
            }}
          />
        </Animated.View>
      </View>
    </Modal>
  );
}

const createTeamBackToFromPath = (pathname = "") => {
  if (pathname.includes("/teams")) return "/(tabs)/teams";
  if (pathname.includes("/posts")) return "/(tabs)/posts";
  if (pathname.includes("/invitations")) return "/(tabs)/invitations";
  if (pathname.includes("/settings")) return "/(tabs)/settings";
  return BACK_TO_HOME;
};

const TabsLayoutInner = () => {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const pathname = usePathname();
  const { isDark } = useAppearance();
  const { refresh: refreshNotifCount } = useNotificationBadge();
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [nudgeVisible, setNudgeVisible] = useState(false);
  const flashAICallLive = useFlashAIState((s) => s.live);
  const { width: screenW } = useWindowDimensions();
  const { backendUser } = useBackendAuth();
  const nudgeName = useMemo(() => {
    const raw = backendUser?.firstName || backendUser?.fullName || backendUser?.name || backendUser?.username || "";
    const first = String(raw).includes("@") ? "" : String(raw).trim().split(/\s+/)[0];
    return first ? first.charAt(0).toUpperCase() + first.slice(1) : "";
  }, [backendUser]);
  const tabBarBottom = Math.max(insets.bottom, tabBar.horizontalInset);
  const createMenuBottomOffset = tabBarBottom + TAB_PILL_HEIGHT + 18;
  const nudgeRight = Math.max(0, (screenW - 480) / 2) + TAB_SIDE_INSET;

  useFocusEffect(useCallback(() => {
    refreshNotifCount();
  }, [refreshNotifCount]));

  const closeCreateMenu = useCallback(() => setCreateMenuOpen(false), []);

  const handleCreateAction = useCallback(
    (key) => {
      setCreateMenuOpen(false);
      if (key === "tournament") {
        router.push({ pathname: "/tournament", params: { backTo: BACK_TO_HOME } });
        return;
      }
      if (key === "post") {
        router.push({ pathname: "/create-post", params: { backTo: BACK_TO_HOME } });
        return;
      }
      router.navigate({
        pathname: "/(tabs)/CreateTeam",
        params: { backTo: createTeamBackToFromPath(pathname) },
      });
    },
    [pathname, router],
  );

  const TabIcon = ({ focused, Icon, forceActive = false }) => {
    const IconLib = Icon.lib;
    const active = focused || forceActive;
    return (
      <View
        style={{
          width: TAB_SELECT_SIZE,
          height: TAB_SELECT_SIZE,
          borderRadius: TAB_SELECT_SIZE / 2,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "transparent",
          flexShrink: 0,
          alignSelf: "center",
        }}
      >
        <IconLib
          name={Icon.name}
          size={22}
          color={active ? "#111827" : "rgba(255,255,255,0.72)"}
        />
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: isDark ? "#121214" : "#f8f9fa" }}>
      <Tabs
        backBehavior="none"
        tabBar={(props) => (
          <FloatingPillTabBar
            {...props}
            bottomInset={tabBarBottom}
            isDark={isDark}
            botHighlight={nudgeVisible}
            createActive={createMenuOpen}
            onCreatePress={() => setCreateMenuOpen((open) => !open)}
            onSidePress={() => {
              setCreateMenuOpen(false);
              router.push("/flash-ai");
            }}
            renderTabIcon={({ route, focused }) => {
              const tab = tabs.find((t) => t.name === route.name);
              if (!tab || tab.hideFromBar) return null;
              return <TabIcon focused={focused} Icon={tab.icon} />;
            }}
          />
        )}
        screenOptions={{
          headerShown: false,
          tabBarShowLabel: false,
          // Keep tab scenes mounted so Home (and others) don't remount cold on every visit.
          detachInactiveScreens: false,
          freezeOnBlur: true,
          sceneStyle: {
            backgroundColor: isDark ? "#121214" : "#f8f9fa",
          },
          tabBarStyle: {
            position: "absolute",
            backgroundColor: "transparent",
            borderTopWidth: 0,
            elevation: 0,
            height: 0,
          },
        }}
      >
        {tabs.map((tab) => {
          const hideFromBar = !!tab.hideFromBar;
          return (
            <Tabs.Screen
              key={tab.name}
              name={tab.name}
              options={{
                title: tab.title,
                // CreateTeam / Invitations stay off the pill (create menu / Home header)
                href: hideFromBar ? null : undefined,
              }}
            />
          );
        })}
      </Tabs>

      <FlashAINudgeBubble
        userName={nudgeName}
        bottom={tabBarBottom + TAB_PILL_HEIGHT + 14}
        right={nudgeRight}
        anchorSize={TAB_PILL_HEIGHT}
        enabled={(pathname === "/" || pathname === "/index") && !createMenuOpen && !flashAICallLive}
        onVisibleChange={setNudgeVisible}
        onOpen={(prompt) => {
          setCreateMenuOpen(false);
          router.push({ pathname: "/flash-ai", params: prompt ? { prompt, t: String(Date.now()) } : {} });
        }}
      />

      <CreateActionMenu
        visible={createMenuOpen}
        bottomOffset={createMenuBottomOffset}
        onClose={closeCreateMenu}
        onSelect={handleCreateAction}
      />
    </View>
  );
};

const TabsLayout = () => (
  <HomeScrollProvider>
    <HomeHeroAccentProvider>
      <TabsLayoutInner />
    </HomeHeroAccentProvider>
  </HomeScrollProvider>
);

export default TabsLayout;
