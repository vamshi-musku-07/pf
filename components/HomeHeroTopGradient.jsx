import { StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Extrapolation,
  interpolate,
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

  return (
    <AnimatedGradient
      pointerEvents="none"
      colors={colors}
      locations={[0, 0.42, 1]}
      style={[styles.wash, { height }, style]}
    />
  );
}

const styles = StyleSheet.create({
  wash: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 0,
  },
});
