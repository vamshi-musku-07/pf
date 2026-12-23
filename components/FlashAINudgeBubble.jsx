import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";
import { recordNudgeDismissed, recordNudgeIgnored, recordNudgeShown, shouldShowNudge } from "@/lib/flashAINudge";

const BOT_GIF = require("../assets/videos/bot2.gif");
const LIME = "#9AEA62";
// Let the user settle on Home first; a pop-up the moment the app opens feels pushy.
const SHOW_DELAY_MS = 4000;
const TYPING_MS = 1100;
const AUTO_HIDE_MS = 10000;

const LINES = {
  morning: ["Need a hand planning today's game?", "Want me to find a court for this morning?"],
  afternoon: ["Need assistance? I can sort courts, games and events.", "Looking for something to play this evening?"],
  evening: ["Free tonight? I can find events near you.", "Want a court for tonight? I'll find the closest one."],
  night: ["Planning tomorrow? I can line it all up for you.", "Still up? Ask me anything about your teams."],
};

const CHIPS = [
  { label: "Courts near me", icon: "location", prompt: "Show me the courts near me" },
  { label: "Events near me", icon: "sparkles", prompt: "Show me events near me" },
  { label: "My next game", icon: "calendar", prompt: "When is our next game?" },
];

const partOfDay = () => {
  const h = new Date().getHours();
  return h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : h >= 17 && h < 22 ? "evening" : "night";
};

function TypingDots() {
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(0.3))).current;
  useEffect(() => {
    const loops = dots.map((d, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 140),
          Animated.timing(d, { toValue: 1, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(d, { toValue: 0.3, duration: 280, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          Animated.delay((2 - i) * 140),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [dots]);
  return (
    <View style={styles.typing}>
      {dots.map((d, i) => (
        <Animated.View
          key={i}
          style={[styles.typingDot, { opacity: d, transform: [{ translateY: d.interpolate({ inputRange: [0.3, 1], outputRange: [0, -3] }) }] }]}
        />
      ))}
    </View>
  );
}

/**
 * "Hey Vamshi, need assistance?" card that pops out of the tab-bar bot, like the assistant is
 * calling the user. How often it may appear lives in lib/flashAINudge. Types first, then offers
 * one-tap shortcuts. Tapping anywhere opens Flash AI.
 */
export default function FlashAINudgeBubble({ userName = "", bottom, right, anchorSize = 68, enabled = true, onOpen, onVisibleChange }) {
  const [visible, setVisible] = useState(false);
  const [typing, setTyping] = useState(true);
  const appear = useRef(new Animated.Value(0)).current;
  const content = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const shownRef = useRef(false);
  const timers = useRef([]);

  const line = useMemo(() => {
    const list = LINES[partOfDay()];
    return list[Math.floor(Math.random() * list.length)];
  }, []);
  const name = String(userName || "").trim();

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const hide = (instant = false) => {
    clearTimers();
    if (instant) {
      appear.setValue(0);
      setVisible(false);
      return;
    }
    Animated.timing(appear, { toValue: 0, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => setVisible(false));
  };

  useEffect(() => {
    onVisibleChange?.(visible);
  }, [visible, onVisibleChange]);

  useEffect(() => {
    if (!enabled) {
      // Leaving Home (or opening a menu) hides it quietly; that doesn't count against the user.
      clearTimers();
      if (visible) hide(true);
      return undefined;
    }
    if (shownRef.current) return undefined;
    let cancelled = false;
    (async () => {
      if (!(await shouldShowNudge()) || cancelled) return;
      timers.current.push(
        setTimeout(() => {
          if (cancelled) return;
          shownRef.current = true;
          recordNudgeShown();
          setTyping(true);
          content.setValue(0);
          setVisible(true);
          Animated.spring(appear, { toValue: 1, friction: 7, tension: 70, useNativeDriver: true }).start();
          timers.current.push(
            setTimeout(() => {
              setTyping(false);
              Animated.timing(content, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
            }, TYPING_MS),
          );
          timers.current.push(
            setTimeout(() => {
              recordNudgeIgnored();
              hide();
            }, AUTO_HIDE_MS),
          );
        }, SHOW_DELAY_MS),
      );
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  useEffect(() => {
    if (!visible) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, bob]);

  useEffect(() => () => clearTimers(), []);

  if (!visible) return null;

  const open = (prompt) => {
    hide(true);
    onOpen?.(prompt);
  };

  const cardStyle = {
    opacity: appear,
    transform: [
      { translateY: Animated.add(appear.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }), bob.interpolate({ inputRange: [0, 1], outputRange: [0, -3] })) },
      { scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] }) },
    ],
  };
  const contentStyle = {
    opacity: content,
    transform: [{ translateY: content.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }],
  };

  return (
    <Animated.View pointerEvents="box-none" style={[styles.wrap, { bottom, right }, cardStyle]}>
      <Pressable onPress={() => open(null)} accessibilityRole="button" accessibilityLabel={`Flash AI: Hey ${name || "there"}, need assistance? Tap to chat.`}>
        <View style={styles.shadow}>
          <LinearGradient colors={["#1E1F24", "#0E0F12"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
            <View style={styles.header}>
              <View style={styles.avatarWrap}>
                <Image source={BOT_GIF} style={styles.avatar} contentFit="cover" />
                <View style={styles.onlineDot} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.brand}>Flash AI</Text>
                <Text style={styles.status}>{typing ? "typing…" : "Your sports assistant · now"}</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  recordNudgeDismissed();
                  hide();
                }}
                hitSlop={10} style={styles.close} accessibilityRole="button" accessibilityLabel="Dismiss">
                <Ionicons name="close" size={14} color="rgba(255,255,255,0.55)" />
              </TouchableOpacity>
            </View>

            {typing ? (
              <TypingDots />
            ) : (
              <Animated.View style={contentStyle}>
                <Text style={styles.hey}>
                  Hey{name ? " " : ""}
                  <Text style={styles.name}>{name || "there"}</Text> 👋
                </Text>
                <Text style={styles.line}>{line}</Text>
                <View style={styles.chips}>
                  {CHIPS.map((c) => (
                    <TouchableOpacity key={c.label} onPress={() => open(c.prompt)} activeOpacity={0.8} style={styles.chip} accessibilityRole="button" accessibilityLabel={c.label}>
                      <Ionicons name={c.icon} size={11} color="rgba(255,255,255,0.7)" />
                      <Text style={styles.chipText}>{c.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={styles.cta}>
                  <Text style={styles.ctaText}>Tap to talk to me</Text>
                  <Ionicons name="mic" size={12} color="#0E0F12" />
                </View>
              </Animated.View>
            )}
          </LinearGradient>
          <View style={[styles.tail, { right: anchorSize / 2 - 8 }]} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", width: 286, zIndex: 50 },
  shadow: {
    borderRadius: 22,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 20,
  },
  card: {
    borderRadius: 22,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
  },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatarWrap: { width: 34, height: 34 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: "#000" },
  onlineDot: {
    position: "absolute",
    right: -1,
    bottom: -1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: LIME,
    borderWidth: 2,
    borderColor: "#15161A",
  },
  brand: { color: "#FFFFFF", fontSize: 13, fontFamily: fonts.bold, letterSpacing: 0.2 },
  status: { color: "rgba(255,255,255,0.5)", fontSize: 11, fontFamily: fonts.regular, marginTop: 1 },
  close: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.07)",
    alignItems: "center",
    justifyContent: "center",
  },
  typing: { flexDirection: "row", gap: 5, paddingVertical: 12, paddingLeft: 4 },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.75)" },
  hey: { color: "#FFFFFF", fontSize: 20, lineHeight: 26, fontFamily: fonts.bold, marginTop: 12 },
  name: { color: "#FFFFFF" },
  line: { color: "rgba(255,255,255,0.7)", fontSize: 13, lineHeight: 19, fontFamily: fonts.regular, marginTop: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  chipText: { color: "rgba(255,255,255,0.9)", fontSize: 11, fontFamily: fonts.semiBold },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 12,
    height: 36,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
  },
  ctaText: { color: "#0E0F12", fontSize: 13, fontFamily: fonts.bold },
  tail: {
    position: "absolute",
    bottom: -7,
    width: 16,
    height: 16,
    backgroundColor: "#0F1013",
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.08)",
    transform: [{ rotate: "45deg" }],
  },
});
