import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { usePathname, useRouter, useSegments } from "expo-router";
import { useEffect, useRef } from "react";
import { Animated, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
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
const MARGIN = 12;
const DRAG_THRESHOLD = 6;

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Flash AI bot on every page. Tab screens already show the bot in the tab bar, so the idle
 * bubble appears everywhere else. While a voice call runs in the background it becomes a live
 * pill with a Stop button on every page; tapping the bot returns to the conversation.
 * Users can drag the bubble or pill anywhere on the screen.
 */
export default function FlashAIFloatingButton() {
  const router = useRouter();
  const pathname = usePathname();
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const { isSignedIn } = useBackendAuth();
  const live = useFlashAIState((s) => s.live);
  const phase = useFlashAIState((s) => s.phase);
  const pulse = useRef(new Animated.Value(0)).current;

  const sizeRef = useRef({ w: BUBBLE, h: BUBBLE });
  const boundsRef = useRef({ winW, winH, top: insets.top, bottom: insets.bottom });
  boundsRef.current = { winW, winH, top: insets.top, bottom: insets.bottom };

  const initialX = Math.max(MARGIN, winW - BUBBLE - 16);
  const initialY = Math.max(insets.top + MARGIN, winH - insets.bottom - 96 - BUBBLE);
  const pos = useRef(new Animated.ValueXY({ x: initialX, y: initialY })).current;
  const currentPos = useRef({ x: initialX, y: initialY });
  const dragOrigin = useRef({ x: initialX, y: initialY });

  const clampToScreen = (x, y) => {
    const { winW: w, winH: h, top, bottom } = boundsRef.current;
    const { w: elW, h: elH } = sizeRef.current;
    return {
      x: clamp(x, MARGIN, w - elW - MARGIN),
      y: clamp(y, top + MARGIN, h - bottom - elH - MARGIN),
    };
  };

  const snapToEdge = (x, y, vx = 0) => {
    const { winW: w } = boundsRef.current;
    const { w: elW } = sizeRef.current;
    const clamped = clampToScreen(x, y);
    const centerX = clamped.x + elW / 2;
    const goRight = Math.abs(vx) > 0.35 ? vx > 0 : centerX >= w / 2;
    return {
      x: goRight ? Math.max(MARGIN, w - elW - MARGIN) : MARGIN,
      y: clamped.y,
    };
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) => Math.hypot(g.dx, g.dy) > DRAG_THRESHOLD,
      onPanResponderGrant: () => {
        dragOrigin.current = { ...currentPos.current };
      },
      onPanResponderMove: (_, g) => {
        const next = clampToScreen(dragOrigin.current.x + g.dx, dragOrigin.current.y + g.dy);
        currentPos.current = next;
        pos.setValue(next);
      },
      onPanResponderRelease: (_, g) => {
        const next = snapToEdge(dragOrigin.current.x + g.dx, dragOrigin.current.y + g.dy, g.vx);
        currentPos.current = next;
        Animated.spring(pos, { toValue: next, useNativeDriver: false, speed: 18, bounciness: 6 }).start();
      },
      onPanResponderTerminate: (_, g) => {
        const next = snapToEdge(dragOrigin.current.x + g.dx, dragOrigin.current.y + g.dy, g.vx);
        currentPos.current = next;
        Animated.spring(pos, { toValue: next, useNativeDriver: false, speed: 18, bounciness: 6 }).start();
      },
    }),
  ).current;

  const handleLayout = (e) => {
    const { width, height } = e.nativeEvent.layout;
    if (!width || !height) return;
    sizeRef.current = { w: width, h: height };
    const clamped = clampToScreen(currentPos.current.x, currentPos.current.y);
    if (clamped.x !== currentPos.current.x || clamped.y !== currentPos.current.y) {
      currentPos.current = clamped;
      pos.setValue(clamped);
    }
  };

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
    !isSignedIn || segments[0] === "(auth)" || pathname?.startsWith("/flash-ai") ||
    (!live && (onTabs || segments[0] === "onboarding-setup" || segments[0] === "find-match"));
  if (hidden) return null;

  const open = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push("/flash-ai");
  };

  const stop = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    stopFlashAICall();
  };

  const dragStyle = [styles.floating, { transform: pos.getTranslateTransform() }];

  if (!live) {
    return (
      <Animated.View style={dragStyle} onLayout={handleLayout} {...panResponder.panHandlers}>
        <Pressable
          onPress={open}
          hitSlop={8}
          style={({ pressed }) => [styles.bubble, { transform: [{ scale: pressed ? 0.94 : 1 }] }]}
          accessibilityRole="button"
          accessibilityLabel="Open Flash AI assistant"
        >
          <FlashAIBotVideo size={BUBBLE} />
        </Pressable>
      </Animated.View>
    );
  }

  const ring = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] });

  return (
    <Animated.View style={[styles.floating, styles.pill, { transform: pos.getTranslateTransform() }]} onLayout={handleLayout} {...panResponder.panHandlers}>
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
    </Animated.View>
  );
}

const shadow = {
  elevation: 10,
  shadowColor: "#000",
  shadowOpacity: 0.25,
  shadowRadius: 12,
  shadowOffset: { width: 0, height: 5 },
};

const styles = StyleSheet.create({
  floating: {
    position: "absolute",
    top: 0,
    left: 0,
    zIndex: 999,
  },
  bubble: {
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
