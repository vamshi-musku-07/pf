import { tabs } from "@/constants/data";
import { components } from "@/constants/theme";
import { useAppearance } from "@/context/AppearanceContext";
import { Ionicons } from "@expo/vector-icons";
import { Tabs, useRouter, useFocusEffect } from "expo-router";
import { BottomTabBar } from "@react-navigation/bottom-tabs";
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { HomeScrollProvider } from "@/context/HomeScrollContext";
import { HomeHeroAccentProvider } from "@/context/HomeHeroAccentContext";
import { useNotificationBadge } from "@/context/NotificationBadgeContext";
import { BACK_TO_HOME } from "@/lib/navigationBack";

import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { BlurView } from "expo-blur";

const tabBar = components.tabBar;
/** Pill taller than the lime circle so ends stay dark (circle never fills the capsule tips). */
const TAB_PILL_HEIGHT = 68;
const TAB_PILL_RADIUS = 999;
const TAB_SELECT_SIZE = 52;
const TAB_SIDE_INSET = 14;
const TAB_LIME = "#9AEA62";

function tabBarGlass(isDark) {
  if (isDark) {
    return {
      // SaaS dark charcoal glass — not whitish
      fill: Platform.OS === "ios" ? "rgba(28,28,32,0.78)" : "rgba(32,32,36,0.94)",
      border: "rgba(255,255,255,0.12)",
      blurTint: "dark",
      blurIntensity: Platform.OS === "ios" ? 48 : 90,
      highlight: "rgba(255,255,255,0.04)",
    };
  }
  return {
    // Same dark pill as dark theme — just a bit more see-through in light mode
    fill: Platform.OS === "ios" ? "rgba(22,22,24,0.52)" : "rgba(24,24,26,0.72)",
    border: "rgba(255,255,255,0.16)",
    blurTint: "dark",
    blurIntensity: Platform.OS === "ios" ? 40 : 70,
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
      <BlurView
        intensity={glass.blurIntensity}
        tint={glass.blurTint}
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

/** ~80% violet · 10% purple · 10% pink */
const CREATE_BORDER = ["#6D28D9", "#7C3AED", "#A855F7", "#EC4899", "#7C3AED", "#6D28D9"];
const CREATE_BORDER_STOPS = [0, 0.55, 0.78, 0.9, 0.96, 1];
const CREATE_RING = 2.5;

function RainbowCreateButton({ onPress, active, isDark }) {
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 4200,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin]);

  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const outer = TAB_PILL_HEIGHT;
  const inner = TAB_PILL_HEIGHT - CREATE_RING * 2;

  return (
    <TouchableOpacity
      activeOpacity={0.88}
      onPress={onPress}
      style={{
        width: outer,
        height: outer,
        borderRadius: outer / 2,
        shadowColor: "#7C3AED",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.3,
        shadowRadius: 12,
        elevation: 16,
      }}
    >
      <View
        style={{
          width: outer,
          height: outer,
          borderRadius: outer / 2,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            width: outer * 1.65,
            height: outer * 1.65,
            transform: [{ rotate }],
          }}
        >
          <LinearGradient
            colors={CREATE_BORDER}
            locations={CREATE_BORDER_STOPS}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ width: "100%", height: "100%" }}
          />
        </Animated.View>

        <View
          style={{
            width: inner,
            height: inner,
            borderRadius: inner / 2,
            overflow: "hidden",
          }}
        >
          <GlassSurface
            isDark={isDark}
            showBorder={false}
            style={{
              width: inner,
              height: inner,
              borderRadius: inner / 2,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name="add"
              size={26}
              color={active ? TAB_LIME : "#F5F5F7"}
              style={{ transform: [{ rotate: active ? "45deg" : "0deg" }] }}
            />
          </GlassSurface>
        </View>
      </View>
    </TouchableOpacity>
  );
}

function FloatingPillTabBar({
  bottomInset = 20,
  onSidePress,
  sideActive = false,
  isDark = true,
  ...props
}) {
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
        <View
          style={{
            flex: 1,
            borderRadius: TAB_PILL_RADIUS,
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: isDark ? 0.45 : 0.28,
            shadowRadius: 18,
            elevation: 18,
            backgroundColor: "transparent",
          }}
        >
          <GlassSurface
            isDark={isDark}
            style={{
              height: TAB_PILL_HEIGHT,
              borderRadius: TAB_PILL_RADIUS,
            }}
          >
            <BottomTabBar
              {...props}
              style={{
                position: "relative",
                backgroundColor: "transparent",
                borderTopWidth: 0,
                elevation: 0,
                height: TAB_PILL_HEIGHT,
                paddingBottom: 0,
                paddingTop: 0,
                paddingHorizontal: 16,
                margin: 0,
              }}
              safeAreaInsets={{ top: 0, right: 0, bottom: 0, left: 0 }}
            />
          </GlassSurface>
        </View>

        <RainbowCreateButton
          onPress={onSidePress}
          active={sideActive}
          isDark={isDark}
        />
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

const TabsLayoutInner = () => {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isDark } = useAppearance();
  const { refresh: refreshNotifCount } = useNotificationBadge();
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const tabBarBottom = Math.max(insets.bottom, tabBar.horizontalInset);
  const createMenuBottomOffset = tabBarBottom + TAB_PILL_HEIGHT + 18;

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
      router.navigate("/(tabs)/CreateTeam");
    },
    [router],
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
          backgroundColor: active ? TAB_LIME : "transparent",
          // Keep a true circle — never stretch to fill the tab slot
          flexShrink: 0,
          alignSelf: "center",
          overflow: "hidden",
        }}
      >
        <IconLib
          name={Icon.name}
          size={24}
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
            sideActive={createMenuOpen}
            onSidePress={() => setCreateMenuOpen((open) => !open)}
          />
        )}
        screenOptions={{
          headerShown: false,
          tabBarShowLabel: false,
          // Prevent RN from painting the whole tab slot lime — only our icon circle should be lime
          tabBarActiveBackgroundColor: "transparent",
          tabBarInactiveBackgroundColor: "transparent",
          tabBarStyle: {
            backgroundColor: "transparent",
            borderTopWidth: 0,
            elevation: 0,
            height: TAB_PILL_HEIGHT,
            paddingBottom: 0,
            paddingTop: 0,
            paddingHorizontal: 0,
          },
          tabBarButton: (props) => {
            const {
              children,
              style,
              onPress,
              onLongPress,
              accessibilityState,
              accessibilityLabel,
              testID,
              ...rest
            } = props;
            return (
              <Pressable
                {...rest}
                onPress={onPress}
                onLongPress={onLongPress}
                accessibilityState={accessibilityState}
                accessibilityLabel={accessibilityLabel}
                testID={testID}
                style={[
                  style,
                  {
                    flex: 1,
                    height: TAB_PILL_HEIGHT,
                    padding: 0,
                    margin: 0,
                    justifyContent: "center",
                    alignItems: "center",
                    overflow: "visible",
                    backgroundColor: "transparent",
                  },
                ]}
              >
                {children}
              </Pressable>
            );
          },
          tabBarItemStyle: {
            height: TAB_PILL_HEIGHT,
            padding: 0,
            marginHorizontal: 4,
            justifyContent: "center",
            alignItems: "center",
            overflow: "visible",
            backgroundColor: "transparent",
          },
          tabBarIconStyle: {
            width: TAB_SELECT_SIZE,
            height: TAB_SELECT_SIZE,
            margin: 0,
            alignItems: "center",
            justifyContent: "center",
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
                // CreateTeam stays off the pill — create is the right circle
                href: hideFromBar ? null : undefined,
                tabBarIcon: ({ focused }) =>
                  hideFromBar ? null : <TabIcon focused={focused} Icon={tab.icon} />,
              }}
            />
          );
        })}
      </Tabs>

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
