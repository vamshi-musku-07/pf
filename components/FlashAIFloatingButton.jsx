import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { usePathname, useRouter, useSegments } from "expo-router";
import { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import FlashAIBotVideo from "@/components/FlashAIBotVideo";
import { fonts } from "@/constants/typography";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { stopFlashAICall, useFlashAIState } from "@/lib/flashAISession";

const PHASE_LABEL = {
  listening: "Listening…",
  speaking: "Flash speaking",
  thinking: "Connecting…",
  idle: "Flash live",
};

const BUBBLE = 58;

/**
 * Flash AI bot on every page. Tab screens already show the bot in the tab bar, so the idle
 * bubble appears everywhere else. While a voice call runs in the background it becomes a live
 * pill with a Stop button on every page; tapping the bot returns to the conversation.
 */
export default function FlashAIFloatingButton() {
  const router = useRouter();
  const pathname = usePathname();
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const { isSignedIn } = useBackendAuth();
  const live = useFlashAIState((s) => s.live);
  const phase = useFlashAIState((s) => s.phase);
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!live) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [live, pulse]);

  const onTabs = segments[0] === "(tabs)";
  const hidden =
    !isSignedIn || segments[0] === "(auth)" || pathname?.startsWith("/flash-ai") || (!live && onTabs);
  if (hidden) return null;

  const open = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push("/flash-ai");
  };

  const stop = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    stopFlashAICall();
  };

  const bottom = insets.bottom + 96;

  if (!live) {
    return (
      <Pressable
        onPress={open}
        hitSlop={8}
        style={({ pressed }) => [styles.bubble, { bottom, transform: [{ scale: pressed ? 0.94 : 1 }] }]}
        accessibilityRole="button"
        accessibilityLabel="Open Flash AI assistant"
      >
        <FlashAIBotVideo size={BUBBLE} />
      </Pressable>
    );
  }

  const ring = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] });

  return (
    <View style={[styles.pill, { bottom }]}>
      <Pressable onPress={open} style={styles.pillMain} accessibilityRole="button" accessibilityLabel="Return to Flash AI">
        <Animated.View style={[styles.avatarRing, { opacity: ring }]} />
        <FlashAIBotVideo size={34} />
        <Text style={styles.label} numberOfLines={1}>
          {PHASE_LABEL[phase] || PHASE_LABEL.idle}
        </Text>
      </Pressable>
      <Pressable onPress={stop} hitSlop={8} style={styles.stop} accessibilityRole="button" accessibilityLabel="Stop Flash AI">
        <Ionicons name="stop" size={14} color="#FFFFFF" />
        <Text style={styles.stopText}>Stop</Text>
      </Pressable>
    </View>
  );
}

const shadow = {
  elevation: 10,
  shadowColor: "#000",
  shadowOpacity: 0.25,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 5 },
  zIndex: 999,
};

const styles = StyleSheet.create({
  bubble: {
    position: "absolute",
    right: 16,
    width: BUBBLE,
    height: BUBBLE,
    borderRadius: BUBBLE / 2,
    backgroundColor: "#111111",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.9)",
    overflow: "hidden",
    ...shadow,
  },
  pill: {
    position: "absolute",
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#111111",
    borderRadius: 28,
    paddingLeft: 6,
    paddingRight: 6,
    paddingVertical: 5,
    ...shadow,
  },
  pillMain: { flexDirection: "row", alignItems: "center", gap: 8, maxWidth: 200 },
  avatarRing: {
    position: "absolute",
    top: -3,
    left: -3,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: "#34D399",
  },
  label: { color: "#FFFFFF", fontFamily: fonts.medium, fontSize: 13 },
  stop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginLeft: 10,
    backgroundColor: "#EF4444",
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  stopText: { color: "#FFFFFF", fontFamily: fonts.semiBold, fontSize: 13 },
});
