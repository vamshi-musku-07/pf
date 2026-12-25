import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { colors, spacing } from "@/constants/theme";
import { APP_THEME } from "@/constants/appearanceTheme";
import { fonts } from "@/constants/typography";
import Reveal from "@/components/celebration/Reveal";
import { progress, settle } from "@/components/celebration/motion";
import { DEFAULT_PROFILE_IMAGE } from "@/lib/profileImageUpload";
import { art } from "./art";

const rim = /** @type {const} */ ([colors.appGray, colors.appSurface, APP_THEME.dark.border, colors.appGrayLight]);
const reflection = /** @type {const} */ (["transparent", "rgba(255,255,255,0.16)", "transparent"]);

function Portrait({ player }) {
  const [failed, setFailed] = useState(false);
  return (
    <View style={styles.portrait}>
      <Image source={DEFAULT_PROFILE_IMAGE} style={StyleSheet.absoluteFill} contentFit="cover" />
      {!!player.picture && !failed && (
        <Image
          source={{ uri: player.picture }}
          style={StyleSheet.absoluteFill}
          cachePolicy="memory-disk"
          contentFit="cover"
          onError={() => setFailed(true)}
        />
      )}
    </View>
  );
}

function Rating({ value, time }) {
  // Roll only the digits of the actual rating into place.
  const roll = useAnimatedStyle(() => ({
    transform: [{ translateY: 26 * (1 - progress(time.value, 3.67, 4.14)) }],
  }));
  return (
    <View style={styles.rating}>
      <Text style={styles.detail}>Provisional</Text>
      <Animated.Text style={[styles.points, roll]}>{value}</Animated.Text>
    </View>
  );
}

export default function PlayerCard({ player, artwork, motion, width }) {
  const { time, tiltX, tiltY } = motion;
  const [first, second, ...others] = player.sports;
  const sportLine = [first?.label, second?.label, others.length ? `+${others.length}` : null]
    .filter(Boolean).join("  ·  ");
  const details = [player.location, player.skill].filter(Boolean).join("  ·  ");
  const cardPose = useAnimatedStyle(() => {
    const t = time.value;
    const enter = settle(t, 2.8, 1.08);
    const pullBack = progress(t, 4.2, 5.4);
    return {
      opacity: progress(t, 2.8, 3.12),
      transform: [
        { perspective: 850 },
        { translateY: (1 - enter) * 55 },
        { rotateY: `${-58 * (1 - enter) + tiltX.value * 8}deg` },
        { rotateX: `${20 * (1 - enter) - tiltY.value * 6}deg` },
        { rotateZ: `${-7 * (1 - enter)}deg` },
        { scale: 0.63 + 0.42 * enter - 0.05 * pullBack },
      ],
    };
  });
  const glint = useAnimatedStyle(() => ({
    transform: [
      { translateX: width * (progress(time.value, 3.02, 4.13) * 1.65 - 0.4 + tiltX.value * 0.15) },
      { rotateZ: "22deg" },
    ],
  }));

  return (
    <Animated.View style={[styles.shell, { width }, cardPose]}>
      <LinearGradient colors={rim} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.rim}>
        <View style={[styles.face, { minHeight: width * 0.51 }]}>
          <Image source={artwork?.get(art.material) || art.material} style={StyleSheet.absoluteFill} />
          <Image
            source={artwork?.get(art.wordmark) || art.wordmark}
            contentFit="contain"
            style={styles.wordmark}
            accessibilityLabel="PlayFlash"
          />
          <View style={styles.identity}>
            <Reveal time={time} start={3.04} distance={8}>
              <Portrait player={player} />
            </Reveal>
            <View style={styles.copy}>
              <Reveal time={time} start={3.17}>
                <Text style={styles.name} numberOfLines={2} adjustsFontSizeToFit>{player.name}</Text>
              </Reveal>
              {!!sportLine && (
                <Reveal time={time} start={3.33}>
                  <Text style={styles.sport}>{sportLine}</Text>
                </Reveal>
              )}
            </View>
          </View>
          {(!!details || player.rating !== null) && (
            <Reveal time={time} start={3.52} style={styles.metadata}>
              {!!details && <Text style={[styles.detail, styles.copy]}>{details}</Text>}
              {player.rating !== null && <Rating value={player.rating} time={time} />}
            </Reveal>
          )}
          <Animated.View pointerEvents="none" style={[styles.glint, glint]}>
            <LinearGradient
              colors={reflection}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shell: {
    backgroundColor: APP_THEME.dark.border,
    paddingBottom: 4,
    borderRadius: spacing[6],
    elevation: 9,
    shadowColor: colors.appDark,
    shadowOpacity: 0.27,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 12 },
  },
  rim: { padding: 1.5, borderRadius: spacing[6] },
  face: {
    overflow: "hidden",
    borderRadius: spacing[6] - 1.5,
    backgroundColor: APP_THEME.dark.surface,
    padding: spacing[4],
    justifyContent: "space-between",
    gap: spacing[3],
  },
  wordmark: { width: 99, height: 35 },
  identity: { flexDirection: "row", gap: spacing[3], alignItems: "center", paddingRight: spacing[3] },
  portrait: {
    width: 54, height: 54, borderRadius: 27, overflow: "hidden",
    borderWidth: 1.5, borderColor: colors.appGreen, backgroundColor: colors.appGreen,
    alignItems: "center", justifyContent: "center",
  },
  initials: { color: colors.foreground, fontFamily: fonts.oswaldBold, fontSize: 21 },
  copy: { flex: 1 },
  name: { fontFamily: fonts.oswaldSemiBold, fontSize: 24, lineHeight: 31, color: colors.appSurface },
  sport: { color: colors.appGreen, fontFamily: fonts.semiBold, fontSize: 13, marginTop: 3 },
  metadata: {
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing[2],
    borderTopColor: "rgba(255,255,255,0.18)", borderTopWidth: 1, paddingTop: spacing[2],
  },
  detail: { fontFamily: fonts.medium, color: APP_THEME.dark.text, fontSize: 13 },
  rating: { overflow: "hidden", flexDirection: "row", alignItems: "center", gap: spacing[2] },
  points: { fontFamily: fonts.oswaldSemiBold, color: colors.appGreen, fontSize: 17 },
  glint: { position: "absolute", top: "-40%", left: 0, width: "24%", height: "180%" },
});
