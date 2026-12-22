import { useState } from "react";
import { StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useHomeHeroAccent } from "@/context/HomeHeroAccentContext";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const AnimatedGradient = Animated.createAnimatedComponent(LinearGradient);

/**
 * Soft top wash that crossfades between each hero card's accent colors
 * in sync with the stack swipe / autoplay progress.
 */
export default function HomeHeroTopGradient({ accents = [], isDark = false }) {
  const insets = useSafeAreaInsets();
  const accent = useHomeHeroAccent();
  const n = accents.length;

  if (!accent || n === 0) return null;

  return (
    <>
      {accents.map((item, index) => (
        <HeroGradientLayer
          key={item.key || index}
          index={index}
          n={n}
          colors={isDark ? item.dark : item.light}
          ambient={item.ambient}
          isDark={isDark}
          videoTime={accent.videoTime}
          // Cover header → hero only (shorter wash = less overdraw while scrolling)
          height={insets.top + 420}
          frontIndex={accent.frontIndex}
          progress={accent.progress}
          direction={accent.direction}
        />
      ))}
    </>
  );
}

function HeroGradientLayer({
  index,
  n,
  colors,
  ambient,
  isDark,
  videoTime,
  height,
  frontIndex,
  progress,
  direction,
}) {
  const style = useAnimatedStyle(() => {
    const front = ((frontIndex.value % n) + n) % n;
    const p = progress.value;
    const dir = direction.value;
    const next = dir > 0 ? (front + 1) % n : (front - 1 + n) % n;

    let opacity = 0;
    if (index === front) {
      opacity = interpolate(p, [0, 1], [1, 0], Extrapolation.CLAMP);
    } else if (index === next) {
      opacity = interpolate(p, [0, 1], [0, 1], Extrapolation.CLAMP);
    }

    return { opacity };
  });

  if (ambient) {
    return (
      <Animated.View pointerEvents="none" style={[styles.wash, styles.ambient, { height }, style]}>
        <HeroVideoGlow ambient={ambient} isDark={isDark} videoTime={videoTime} />
      </Animated.View>
    );
  }

  return (
    <AnimatedGradient
      pointerEvents="none"
      colors={colors}
      locations={[0, 0.42, 1]}
      style={[styles.wash, { height }, style]}
    />
  );
}

function HeroVideoGlow({ ambient, isDark, videoTime }) {
  const [time, setTime] = useState(0);

  useAnimatedReaction(
    () => videoTime.value,
    (currentTime, previousTime) => {
      if (currentTime !== previousTime) runOnJS(setTime)(currentTime);
    },
  );

  const { colors, sampleInterval } = ambient;
  const position = Math.min(Math.max(0, time) / sampleInterval, colors.length - 1);
  const start = colors[Math.floor(position)];
  const end = colors[Math.ceil(position)];
  const blend = position % 1;
  const left = interpolateColor(blend, [0, 1], [start[0], end[0]]);
  const right = interpolateColor(blend, [0, 1], [start[1], end[1]]);

  return (
    <Svg width="100%" height="100%" viewBox="0 0 400 420" preserveAspectRatio="none">
      <Defs>
        <RadialGradient id="hero-video-left" cx="26%" cy="12%" r="73%">
          <Stop offset="0" stopColor={left} stopOpacity={isDark ? 0.54 : 0.56} />
          <Stop offset="0.38" stopColor={left} stopOpacity={0.24} />
          <Stop offset="1" stopColor={left} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="hero-video-right" cx="90%" cy="5%" r="65%">
          <Stop offset="0" stopColor={right} stopOpacity={isDark ? 0.49 : 0.5} />
          <Stop offset="0.42" stopColor={right} stopOpacity={0.18} />
          <Stop offset="1" stopColor={right} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="400" height="420" fill="url(#hero-video-left)" />
      <Rect width="400" height="420" fill="url(#hero-video-right)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  ambient: {
    overflow: "hidden",
  },
  wash: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 0,
  },
});
