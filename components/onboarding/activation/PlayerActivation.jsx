import { Image } from "expo-image";
import { StatusBar } from "expo-status-bar";
import { useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import PrimaryButton from "@/components/auth/PrimaryButton";
import { progress, settle, useCelebration } from "@/components/celebration/motion";
import Reveal from "@/components/celebration/Reveal";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { colors, spacing } from "@/constants/theme";
import { fonts } from "@/constants/typography";
import ActivationStage from "./ActivationStage";
import { milestones } from "./art";

function Milestone({ item, index, theme, time, artwork, size }) {
  const start = 4.2 + 0.22 * index;
  const entrance = useAnimatedStyle(() => {
    const remaining = 1 - settle(time.value, start, 0.82);
    return {
      opacity: progress(time.value, start, start + 0.32),
      transform: [
        { perspective: 500 },
        { translateY: remaining * (index === 2 ? 46 : 24) },
        { rotateX: `${index === 0 ? 55 * remaining : 0}deg` },
        { rotateY: `${index === 1 ? -72 * remaining : 0}deg` },
        { rotateZ: `${index === 0 ? -35 * remaining : 0}deg` },
        { scale: 1 - 0.34 * remaining },
      ],
    };
  });
  return (
    <View style={styles.feature}>
      <Animated.View style={[{ width: size, height: size }, entrance]}>
        <Image
          source={artwork?.get(item.image) || item.image}
          style={StyleSheet.absoluteFill}
          contentFit="contain"
        />
      </Animated.View>
      <Reveal time={time} start={start + 0.24} distance={8}>
        <Text style={[styles.featureLabel, { color: theme.text }]}>{item.label}</Text>
      </Reveal>
    </View>
  );
}

export default function PlayerActivation({ player, artwork, onFindMatch, onExplore, onOpenLink }) {
  const { isDark } = useAppearance();
  const theme = getAppTheme(isDark);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const available = height - insets.top - insets.bottom;
  const compact = available < 690;
  const stageWidth = Math.round(Math.min(width - insets.left - insets.right, compact ? 350 : 440));
  const introCenter = useSharedValue(available / 2);
  const motion = useCelebration(7);
  const { time, finished, skip } = motion;
  const leaving = useRef(false);
  const choose = (action) => {
    if (!finished || leaving.current) return;
    leaving.current = true;
    action();
  };
  const glow = useAnimatedStyle(() => ({
    opacity: (isDark ? 0.24 : 0.32) * progress(time.value, 0, 1.12)
      * (1 - 0.72 * progress(time.value, 2.5, 5.4)),
    transform: [{ scale: 0.7 + 0.48 * progress(time.value, 0, 2.6) }],
  }));

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: theme.bg }]}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Animated.View pointerEvents="none" style={[styles.light, glow]}>
        <Image
          source={require("../../../assets/onboarding/activation/light.png")}
          tintColor={colors.appGreen}
          contentFit="contain"
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <ScrollView
        contentContainerStyle={styles.scroll}
        scrollEnabled={finished}
        showsVerticalScrollIndicator={false}
        accessibilityElementsHidden={!finished}
        importantForAccessibility={finished ? "auto" : "no-hide-descendants"}
      >
        <View
          style={{ width: stageWidth, gap: compact ? spacing[3] : spacing[6] }}
          onLayout={({ nativeEvent }) => {
            introCenter.value = Math.min(nativeEvent.layout.height, available - spacing[8]) / 2;
          }}
        >
          <ActivationStage
            player={player} motion={motion} artwork={artwork} theme={theme}
            width={stageWidth} introCenter={introCenter}
          />
          <View style={styles.features}>
            {milestones.map((item, index) => (
              <Milestone
                key={item.label} item={item} index={index} time={time} artwork={artwork}
                theme={theme} size={Math.round(stageWidth * (compact ? 0.16 : 0.19))}
              />
            ))}
          </View>
          <View style={styles.copy}>
            <Reveal time={time} start={5.5} duration={0.74} distance={21}>
              <Text
                accessibilityRole="header"
                accessibilityLiveRegion="polite"
                style={[styles.title, { fontSize: stageWidth * 0.092, color: theme.text }]}
              >
                YOU&apos;RE IN THE GAME<Text style={{ color: isDark ? colors.appGreen : "#00B665" }}>.</Text>
              </Text>
            </Reveal>
            <Reveal time={time} start={5.81}>
              <Text style={[styles.welcome, { color: theme.text }]}>
                Welcome to PlayFlash, {player.name}.
              </Text>
            </Reveal>
            <Reveal time={time} start={6.04}>
              <Text style={[styles.subtitle, { color: theme.textDim }]}>Your sporting journey begins now.</Text>
            </Reveal>
          </View>
          <View style={styles.actions} pointerEvents={finished ? "auto" : "none"}>
            <Reveal time={time} start={6.27} duration={0.65}>
              <PrimaryButton label="FIND MY FIRST MATCH" onPress={() => choose(onFindMatch)} />
            </Reveal>
            <Reveal time={time} start={6.49} duration={0.51}>
              <Pressable
                accessibilityRole="button"
                onPress={() => choose(onExplore)}
                style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
              >
                <Text style={[styles.explore, { color: theme.text }]}>EXPLORE PLAYFLASH</Text>
              </Pressable>
              {onOpenLink && (
                <Pressable style={styles.secondary} accessibilityRole="link" onPress={() => choose(onOpenLink)}>
                  <Text style={[styles.link, { color: theme.text }]}>Continue to shared link</Text>
                </Pressable>
              )}
            </Reveal>
          </View>
        </View>
      </ScrollView>
      {!finished && (
        <Pressable
          accessibilityRole="button" accessibilityLabel="Skip animation"
          onPress={skip} style={[styles.skip, { top: insets.top, right: insets.right + spacing[2] }]}
        >
          <Text style={[styles.link, { color: theme.textDim }]}>Skip</Text>
        </Pressable>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, overflow: "hidden" },
  light: { ...StyleSheet.absoluteFillObject },
  scroll: {
    flexGrow: 1, alignItems: "center", justifyContent: "center", paddingVertical: spacing[4],
  },
  features: { flexDirection: "row", paddingHorizontal: spacing[3] },
  feature: { flex: 1, alignItems: "center", gap: spacing[1] },
  featureLabel: {
    textAlign: "center", fontFamily: fonts.oswaldSemiBold, fontSize: 13, lineHeight: 17,
    letterSpacing: 0.45,
  },
  copy: { gap: spacing[1], paddingHorizontal: spacing[4] },
  title: { fontFamily: fonts.oswaldBold, letterSpacing: -0.7, textAlign: "center" },
  welcome: { textAlign: "center", fontFamily: fonts.jakarta, fontSize: 18, lineHeight: 25 },
  subtitle: { textAlign: "center", fontFamily: fonts.medium, fontSize: 14, lineHeight: 21 },
  actions: { paddingHorizontal: spacing[6], gap: spacing[2] },
  secondary: { minHeight: spacing[12], alignItems: "center", justifyContent: "center" },
  explore: { fontFamily: fonts.oswaldSemiBold, letterSpacing: 0.7, fontSize: 15 },
  link: { fontFamily: fonts.semiBold, fontSize: 14 },
  skip: { position: "absolute", padding: spacing[4] },
  pressed: { opacity: 0.64 },
});
