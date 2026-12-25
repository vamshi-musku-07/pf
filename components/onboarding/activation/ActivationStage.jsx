import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { colors, spacing } from "@/constants/theme";
import { fonts } from "@/constants/typography";
import { progress, settle } from "@/components/celebration/motion";
import Reveal from "@/components/celebration/Reveal";
import PlayerCard from "./PlayerCard";
import { art } from "./art";

const medalRim = /** @type {const} */ (["#D8FBB8", colors.appGreen, "#2F6B1C", "#9AEA62"]);
const medalFace = /** @type {const} */ (["#1C2740", "#0B1324", "#060B17"]);
const medalShine = /** @type {const} */ (["rgba(255,255,255,0.16)", "rgba(255,255,255,0)"]);

function Emblem({ motion, artwork, size, theme }) {
  const { time, tiltX } = motion;
  const [failed, setFailed] = useState(false);
  // Six by six views of the extruded hero mark, from -44° through +44°.
  const angle = useAnimatedStyle(() => {
    const t = time.value;
    const yaw = -40 + 67 * progress(t, 0, 1.48) - 39 * progress(t, 1.48, 2.95);
    const frame = Math.max(0, Math.min(35, Math.round((yaw + 44 + tiltX.value * 12) * 35 / 88)));
    return {
      transform: [
        { translateX: -(frame % 6) * size },
        { translateY: -Math.floor(frame / 6) * size },
      ],
    };
  });
  const pose = useAnimatedStyle(() => {
    const t = time.value;
    const recede = progress(t, 1.16, 2.75);
    return {
      opacity: progress(t, 0, 0.28) * (1 - progress(t, 2.72, 3.08)),
      transform: [
        { translateY: 4 * Math.sin(3 * t) },
        { scale: 0.54 + 0.46 * settle(t, 0, 1) - 0.34 * recede },
      ],
    };
  });
  const label = useAnimatedStyle(() => ({
    opacity: progress(time.value, 0.18, 0.62) * (1 - progress(time.value, 1.25, 1.65)),
  }));
  return (
    <>
      <Animated.View style={[styles.crop, { width: size, height: size }, pose]}>
        {failed ? (
          <Image source={art.mark} tintColor={colors.appGreen} style={StyleSheet.absoluteFill} />
        ) : (
          <Animated.View style={[{ width: size * 6, height: size * 6 }, angle]}>
            <Image
              source={artwork?.get(art.bolt) || art.bolt}
              style={StyleSheet.absoluteFill}
              contentFit="fill"
              allowDownscaling={false}
              onError={() => setFailed(true)}
            />
          </Animated.View>
        )}
      </Animated.View>
      <Animated.Text style={[styles.caption, { color: theme.text, transform: [{ translateY: size }] }, label]}>
        INITIALIZING PLAYER PROFILE
      </Animated.Text>
    </>
  );
}

function Pulse({ time, diameter, theme }) {
  const ring = useAnimatedStyle(() => {
    const t = time.value;
    return {
      opacity: progress(t, 0, 0.36) * (1 - progress(t, 2.45, 3.36)),
      transform: [{ scale: 0.72 + progress(t, 0, 2.7) * 0.28 }, { rotate: `${t * 158}deg` }],
    };
  });
  const ripple = useAnimatedStyle(() => ({
    opacity: 0.8 * (1 - progress(time.value, 0.08, 1.32)),
    transform: [{ scale: 0.21 + progress(time.value, 0, 1.44) * 1.24 }],
  }));
  const circle = { width: diameter, height: diameter, borderRadius: diameter / 2 };
  return (
    <>
      <Animated.View style={[styles.ripple, circle, ripple]} />
      <Animated.View style={[styles.ring, circle, { borderColor: theme.border }, ring]}>
        <View style={[styles.arc, circle]} />
        <View style={styles.spark} />
      </Animated.View>
    </>
  );
}

function Equipment({ sport, index, count, size, width, cardHeight, motion, artwork }) {
  const { time, drift, tiltX, tiltY, finished, still } = motion;
  const pose = useAnimatedStyle(() => {
    const t = time.value;
    const start = 1.2 + 0.16 * index;
    const fly = settle(t, start, 1.12);
    const orbit = progress(t, start, 3.15);
    const dock = progress(t, 2.59 + index * 0.07, 3.64);
    const direction = index === 1 ? -1 : 1;
    const origin = index === 0 ? Math.PI : index === 1 ? 0 : Math.PI / 2;
    const angle = origin + direction * (orbit * 1.06 - 0.23);
    const phase = drift.value + index * 2.1;
    const depth = Math.sin(angle + t * 1.7);
    const perspective = 1 / (1 - 0.14 * depth);
    const radius = fly * width * 0.32 * perspective;
    const slot = count === 1 || index === 2 ? 0 : index === 0 ? -1 : 1;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius * (index === 2 ? 1 : 0.84);
    const endX = slot * width * (count === 2 ? 0.17 : 0.25);
    const endY = -cardHeight.value / 2 - size * 0.66;
    return {
      opacity: progress(t, start, start + 0.31),
      transform: [
        { perspective: 640 },
        { translateX: x * (1 - dock) + endX * dock - 9 * tiltX.value },
        { translateY: y * (1 - dock) + endY * dock + 3.6 * Math.sin(phase) - 7 * tiltY.value },
        { rotateY: `${direction * (62 * (1 - fly) + depth * 20 * (1 - dock))}deg` },
        { rotateZ: `${direction * (44 * (1 - fly) - 16 * orbit) + 2.4 * Math.cos(phase)}deg` },
        { scale: fly * (perspective * (1 - dock) + dock * 0.93) },
      ],
    };
  });
  const glow = useAnimatedStyle(() => {
    const start = 2.59 + index * 0.07;
    return { opacity: 0.35 + 0.65 * progress(time.value, start, start + 1.05) };
  });
  const source = sport.key === "Cricket" ? artwork?.get(art.cricket) || art.cricket : sport.image;
  const inner = size - 6;
  return (
    <Animated.View style={[styles.object, { width: size, height: size }, pose]}>
      <Animated.View style={[styles.medalGlow, { width: size, height: size, borderRadius: size / 2 }, glow]} />
      <LinearGradient
        colors={medalRim}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={[styles.medalRim, { width: size, height: size, borderRadius: size / 2 }]}
      >
        <LinearGradient
          colors={medalFace}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={[styles.medalFace, { width: inner, height: inner, borderRadius: inner / 2 }]}
        >
          <View style={[styles.medalHalo, { width: inner * 0.78, height: inner * 0.78, borderRadius: inner * 0.39 }]} />
          <Image
            source={source}
            contentFit="contain"
            style={{ width: inner * 0.64, height: inner * 0.64 }}
          />
          <LinearGradient
            pointerEvents="none"
            colors={medalShine}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={[styles.medalShine, { borderTopLeftRadius: inner / 2, borderTopRightRadius: inner / 2 }]}
          />
        </LinearGradient>
      </LinearGradient>
    </Animated.View>
  );
}

export default function ActivationStage({ motion, player, width, introCenter, artwork, theme }) {
  const { time, gesture, finished, still } = motion;
  const featured = player.sports.slice(0, 3);
  const size = Math.round(width * (featured.length === 1 ? 0.22 : 0.19));
  const cardHeight = useSharedValue(width * 0.44);
  const height = useSharedValue(0);
  const stagePose = useAnimatedStyle(() => {
    const offset = introCenter.value - height.value + cardHeight.value / 2;
    const lift = 0.52 * progress(time.value, 2.72, 3.97) + 0.48 * progress(time.value, 4.2, 5.47);
    return { transform: [{ translateY: offset * (1 - lift) }] };
  });
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        style={stagePose}
        onLayout={({ nativeEvent }) => { height.value = nativeEvent.layout.height; }}
      >
        <Reveal time={time} start={3.28} distance={-10}>
          <Text style={[styles.activated, { color: theme.text }]}>PLAYER PROFILE ACTIVATED</Text>
        </Reveal>
        <View
          onLayout={({ nativeEvent }) => { cardHeight.value = nativeEvent.layout.height; }}
          style={[styles.center, { marginTop: featured.length ? size * 1.16 + spacing[3] : spacing[5] }]}
        >
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
            {!finished && <Pulse time={time} diameter={width * 0.66} theme={theme} />}
            {featured.map((sport, index) => (
              <Equipment
                key={sport.key} sport={sport} index={index} count={featured.length} size={size}
                cardHeight={cardHeight} width={width} motion={motion} artwork={artwork}
              />
            ))}
            {!finished && !still && (
              <Emblem size={Math.round(width * 0.39)} artwork={artwork} motion={motion} theme={theme} />
            )}
          </View>
          <PlayerCard width={Math.round(width * 0.82)} motion={motion} player={player} artwork={artwork} />
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  crop: { position: "absolute", overflow: "hidden" },
  object: { position: "absolute", alignItems: "center", justifyContent: "center" },
  medalGlow: {
    position: "absolute",
    backgroundColor: "rgba(154,234,98,0.18)",
    shadowColor: colors.appGreen,
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 10,
  },
  medalRim: { padding: 3, alignItems: "center", justifyContent: "center" },
  medalFace: { overflow: "hidden", alignItems: "center", justifyContent: "center" },
  medalHalo: { position: "absolute", backgroundColor: "rgba(154,234,98,0.10)" },
  medalShine: { position: "absolute", top: 0, left: 0, right: 0, height: "48%" },
  ripple: { position: "absolute", borderColor: colors.appGreen, borderWidth: 1.5 },
  ring: { position: "absolute", borderWidth: 1, alignItems: "center" },
  arc: { position: "absolute", top: -1, borderWidth: 2, borderColor: "transparent", borderTopColor: colors.appGreen },
  spark: { width: 7, height: 7, borderRadius: 4, top: -4, backgroundColor: colors.appGreen },
  caption: {
    position: "absolute", textAlign: "center", fontFamily: fonts.oswaldMedium,
    fontSize: 13, letterSpacing: 2,
  },
  activated: {
    fontFamily: fonts.oswaldSemiBold, fontSize: 14, letterSpacing: 2.2, textAlign: "center",
  },
});
