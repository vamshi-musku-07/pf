import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { fonts } from "@/constants/typography";
import { useAppearance } from "@/context/AppearanceContext";
import useKeyboardInset from "@/hooks/useKeyboardInset";

const ACCENT_GREEN = "#00B665";
const SPOKES = Array.from({ length: 12 }, (_, i) => i);

/** Crisp 12-spoke iPhone-style activity spinner that looks native on iOS and Android. */
export function IosSpinner({ size = 20, color = "#FFFFFF" }) {
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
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

  const barW = Math.max(1.8, size * 0.1);
  const barH = Math.max(4.5, size * 0.28);

  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        transform: [{ rotate }],
      }}
    >
      {SPOKES.map((i) => (
        <View
          key={i}
          style={{
            position: "absolute",
            left: (size - barW) / 2,
            top: 0,
            width: barW,
            height: size,
            alignItems: "center",
            transform: [{ rotate: `${i * 30}deg` }],
          }}
        >
          <View
            style={{
              width: barW,
              height: barH,
              borderRadius: barW / 2,
              backgroundColor: color,
              opacity: 0.2 + (i / 12) * 0.8,
            }}
          />
        </View>
      ))}
    </Animated.View>
  );
}

export const SKILL_LEVELS = [
  {
    id: "Beginner",
    label: "Beginner",
    desc: "I'm new to the sport. Baby steps...",
    pillBg: "#ECFCCB",
    pillBgDark: "rgba(132,204,22,0.2)",
    pillText: "#3F6212",
    pillTextDark: "#BEF264",
  },
  {
    id: "Amateur",
    label: "Amateur",
    desc: "I've played it a couple times but it's been casual",
    pillBg: "#CCFBF1",
    pillBgDark: "rgba(20,184,166,0.2)",
    pillText: "#115E59",
    pillTextDark: "#5EEAD4",
  },
  {
    id: "Intermediate",
    label: "Intermediate",
    desc: "Been there, done that. I know what's what!",
    pillBg: "#FEF3C7",
    pillBgDark: "rgba(245,158,11,0.2)",
    pillText: "#92400E",
    pillTextDark: "#FCD34D",
  },
  {
    id: "Advanced",
    label: "Advanced",
    desc: "I'm pretty awesome at it. Bring it on!",
    pillBg: "#FCE7F3",
    pillBgDark: "rgba(236,72,153,0.2)",
    pillText: "#9D174D",
    pillTextDark: "#F9A8D4",
  },
  {
    id: "Professional",
    label: "Professional",
    desc: "Bring me the best!",
    pillBg: "#FFEDD5",
    pillBgDark: "rgba(249,115,22,0.2)",
    pillText: "#9A3412",
    pillTextDark: "#FDBA74",
  },
];

export function CourtGameJoinSheet({ visible, sport = "Game", sending = false, onClose, onSubmit }) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { isDark } = useAppearance();
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    if (visible) setSelected(null);
  }, [visible]);

  const sheetBg = isDark ? "#18181B" : "#FFFFFF";
  const cardBg = isDark ? "#232326" : "#FFFFFF";
  const cardBorder = isDark ? "#2C2C2E" : "#E5E7EB";
  const textPrimary = isDark ? "#F5F5F7" : "#111827";
  const textMuted = isDark ? "#A1A1AA" : "#6B7280";

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={S.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={S.sheetWrap}>
          <TouchableOpacity
            onPress={onClose}
            activeOpacity={0.85}
            style={[S.closeFab, { backgroundColor: sheetBg }]}
            hitSlop={10}
          >
            <Ionicons name="close" size={20} color={textPrimary} />
          </TouchableOpacity>

          <View
            style={[
              S.sheet,
              { backgroundColor: sheetBg, paddingBottom: Math.max(insets.bottom, 12) + 4 },
            ]}
          >
            <Text style={[S.title, { color: textPrimary }]}>
              What&apos;s Your {sport} Skill Level?
            </Text>

            <ScrollView
              style={{ flexGrow: 0, maxHeight: windowHeight * 0.62 }}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={S.optionsList}
            >
              {SKILL_LEVELS.map((lvl) => {
                const active = selected === lvl.id;
                return (
                  <Pressable
                    key={lvl.id}
                    onPress={() => setSelected(lvl.id)}
                    style={[
                      S.optionCard,
                      {
                        backgroundColor: cardBg,
                        borderColor: active ? ACCENT_GREEN : cardBorder,
                      },
                    ]}
                  >
                    <View style={{ flex: 1, paddingRight: 12 }}>
                      <View
                        style={[
                          S.pill,
                          { backgroundColor: isDark ? lvl.pillBgDark : lvl.pillBg },
                        ]}
                      >
                        <Text
                          style={[
                            S.pillText,
                            { color: isDark ? lvl.pillTextDark : lvl.pillText },
                          ]}
                        >
                          {lvl.label}
                        </Text>
                      </View>
                      <Text style={[S.optionDesc, { color: textMuted }]}>{lvl.desc}</Text>
                    </View>

                    <View
                      style={[
                        S.radioOuter,
                        { borderColor: active ? ACCENT_GREEN : isDark ? "#52525B" : "#9CA3AF" },
                      ]}
                    >
                      {active ? <View style={S.radioInner} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>

            <TouchableOpacity
              disabled={!selected || sending}
              onPress={() => selected && onSubmit?.(selected)}
              activeOpacity={0.88}
              style={[
                S.ctaBtn,
                selected || sending
                  ? { backgroundColor: ACCENT_GREEN }
                  : { backgroundColor: isDark ? "#27272A" : "#F3F4F6" },
              ]}
            >
              {sending ? (
                <IosSpinner size={20} color="#FFFFFF" />
              ) : (
                <Text
                  style={[
                    S.ctaText,
                    { color: selected ? "#FFFFFF" : isDark ? "#71717A" : "#9CA3AF" },
                  ]}
                >
                  ALL SET! SEND REQUEST
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function CourtGameQueryModal({ visible, sport = "Game", sending = false, onClose, onSubmit }) {
  const insets = useSafeAreaInsets();
  const { isDark } = useAppearance();
  const keyboardHeight = useKeyboardInset();
  const [text, setText] = useState("");

  useEffect(() => {
    if (visible) setText("");
  }, [visible]);

  const sheetBg = isDark ? "#18181B" : "#FFFFFF";
  const inputBg = isDark ? "#232326" : "#F9FAFB";
  const cardBorder = isDark ? "#2C2C2E" : "#E5E7EB";
  const textPrimary = isDark ? "#F5F5F7" : "#111827";
  const textMuted = isDark ? "#A1A1AA" : "#6B7280";

  const hasText = text.trim().length > 0;
  const canSend = hasText && !sending;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={S.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            S.sheet,
            {
              backgroundColor: sheetBg,
              paddingBottom:
                keyboardHeight > 0
                  ? keyboardHeight + 14
                  : Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          <View style={S.queryHead}>
            <Text style={[S.title, { color: textPrimary, marginBottom: 0 }]}>
              Send Query · {sport}
            </Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={22} color={textMuted} />
            </TouchableOpacity>
          </View>
          <Text style={[S.optionDesc, { color: textMuted, marginTop: 4, marginBottom: 12 }]}>
            Ask the host about court charges, skill level, or equipment. They&apos;ll get notified in the app.
          </Text>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Write your question..."
            placeholderTextColor={textMuted}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
            autoFocus
            style={[
              S.queryInput,
              { backgroundColor: inputBg, borderColor: cardBorder, color: textPrimary },
            ]}
          />
          <TouchableOpacity
            disabled={!canSend}
            onPress={() => canSend && onSubmit?.(text.trim())}
            activeOpacity={0.88}
            style={[
              S.ctaBtn,
              { marginTop: 14 },
              hasText || sending
                ? { backgroundColor: ACCENT_GREEN }
                : { backgroundColor: isDark ? "#27272A" : "#F3F4F6" },
            ]}
          >
            {sending ? (
              <IosSpinner size={20} color="#FFFFFF" />
            ) : (
              <Text
                style={[
                  S.ctaText,
                  { color: hasText ? "#FFFFFF" : isDark ? "#71717A" : "#9CA3AF" },
                ]}
              >
                SEND QUERY
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const S = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  sheetWrap: {
    width: "100%",
  },
  closeFab: {
    alignSelf: "flex-end",
    marginRight: 16,
    marginBottom: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 22,
  },
  title: {
    fontSize: 18,
    fontFamily: fonts.bold,
    marginBottom: 16,
  },
  optionsList: {
    gap: 12,
    paddingBottom: 12,
  },
  optionCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  pill: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    marginBottom: 8,
  },
  pillText: {
    fontSize: 13,
    fontFamily: fonts.bold,
  },
  optionDesc: {
    fontSize: 13,
    fontFamily: fonts.regular,
    lineHeight: 18,
  },
  radioOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioInner: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: ACCENT_GREEN,
  },
  ctaBtn: {
    marginTop: 6,
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: {
    fontSize: 13,
    fontFamily: fonts.extraBold,
    letterSpacing: 0.6,
  },
  queryHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  queryInput: {
    minHeight: 88,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: fonts.regular,
  },
});
