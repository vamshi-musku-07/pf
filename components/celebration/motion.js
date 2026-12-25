import { useCallback, useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import {
  cancelAnimation, Easing, runOnJS, useFrameCallback, useReducedMotion,
  useSharedValue, withRepeat, withSpring, withTiming,
} from "react-native-reanimated";

export function progress(time, start, end) {
  "worklet";
  const u = Math.min(1, Math.max(0, (time - start) / (end - start)));
  return u * u * (3 - 2 * u);
}

// Unit step response of an underdamped spring. Absolute time keeps staggered
// arrivals synchronized even if the device drops a frame.
export function settle(time, start, duration) {
  "worklet";
  const u = Math.max(0, (time - start) / duration);
  if (u >= 1) return 1;
  return 1 - Math.exp(-7 * u) * (Math.cos(7 * u) + Math.sin(7 * u));
}

export function useCelebration(duration) {
  const reduced = useReducedMotion();
  const [still, setStill] = useState(reduced);
  const [finished, setFinished] = useState(reduced);
  const time = useSharedValue(reduced ? duration : 0);
  const drift = useSharedValue(0);
  const tiltX = useSharedValue(0);
  const tiltY = useSharedValue(0);
  const slowFrames = useSharedValue(0);
  const skip = useCallback(() => {
    setStill(true);
    setFinished(true);
  }, []);

  useEffect(() => {
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (enabled) => {
      if (enabled) skip();
    });
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (enabled) skip();
    }).catch(() => {});
    return () => subscription?.remove();
  }, [skip]);

  useEffect(() => {
    if (still) {
      time.value = duration;
      tiltX.value = 0;
      tiltY.value = 0;
      drift.value = 0;
      return;
    }
    time.value = withTiming(duration, { duration: duration * 1000, easing: Easing.linear }, (done) => {
      if (done) runOnJS(setFinished)(true);
    });
    return () => cancelAnimation(time);
  }, [duration, drift, still, tiltX, tiltY, time]);

  useEffect(() => {
    if (!finished || still) return;
    drift.value = withRepeat(withTiming(2 * Math.PI, { duration: 7000, easing: Easing.linear }), -1);
    return () => cancelAnimation(drift);
  }, [drift, finished, still]);

  // A sustained frame time above 40 ms is a better signal than device model.
  const sample = useFrameCallback(useCallback(({ timeSincePreviousFrame }) => {
    "worklet";
    if (!timeSincePreviousFrame) return;
    slowFrames.value = timeSincePreviousFrame > 40 ? slowFrames.value + 1 : 0;
    if (slowFrames.value === 10) runOnJS(skip)();
  }, [skip, slowFrames]));
  useEffect(() => {
    sample.setActive(!finished && !still);
  }, [finished, sample, still]);

  const gesture = Gesture.Pan()
    .enabled(!still)
    .activeOffsetX([-5, 5])
    .failOffsetY([-14, 14])
    .onUpdate(({ translationX, translationY }) => {
      tiltX.value = Math.max(-1, Math.min(1, translationX / 100));
      tiltY.value = Math.max(-1, Math.min(1, translationY / 110));
    })
    .onFinalize(() => {
      tiltX.value = withSpring(0, { damping: 20, stiffness: 180 });
      tiltY.value = withSpring(0, { damping: 20, stiffness: 180 });
    });

  return { time, drift, tiltX, tiltY, gesture, skip, still, finished };
}
