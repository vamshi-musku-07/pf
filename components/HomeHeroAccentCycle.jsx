import { useCallback } from "react";
import { useFocusEffect } from "expo-router";
import { Easing, cancelAnimation, withTiming } from "react-native-reanimated";
import { useHomeHeroAccent } from "@/context/HomeHeroAccentContext";

const SETTLE = { duration: 1450, easing: Easing.bezier(0.4, 0.0, 0.2, 1) };
const INTERVAL_MS = 7200;

/**
 * Drives the Home top-wash crossfade on its own while the hero card stack is hidden.
 * Renders nothing; only advances the shared accent state.
 */
export default function HomeHeroAccentCycle({ count, interval = INTERVAL_MS }) {
  const accent = useHomeHeroAccent();

  useFocusEffect(
    useCallback(() => {
      if (!accent || count < 2) return undefined;
      const { frontIndex, progress, direction, cardCount } = accent;
      cardCount.value = count;

      const timer = setInterval(() => {
        direction.value = 1;
        progress.value = 0;
        progress.value = withTiming(1, SETTLE, (done) => {
          "worklet";
          if (!done) return;
          frontIndex.value = (frontIndex.value + 1) % count;
          progress.value = 0;
        });
      }, interval);

      return () => {
        clearInterval(timer);
        cancelAnimation(progress);
        progress.value = 0;
      };
    }, [accent, count, interval]),
  );

  return null;
}
