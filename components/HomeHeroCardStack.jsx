import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { Image as ExpoImage } from "expo-image";
import { useFocusEffect } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useHomeHeroAccent } from "@/context/HomeHeroAccentContext";

/** Soft settle when autoplay / tap drives the stack alone. */
const AUTOPLAY_SETTLE = {
  duration: 1450,
  easing: Easing.bezier(0.4, 0.0, 0.2, 1),
};
/** Finger release — spring so it keeps the swipe’s momentum. */
const DRAG_SPRING = {
  damping: 22,
  stiffness: 195,
  mass: 0.85,
  overshootClamping: false,
};
const BACK_SPRING = { damping: 24, stiffness: 260, mass: 0.8 };
const AUTOPLAY_MS = 7200;

/**
 * Premium stacked heroes.
 * Front card eases under the next; next rises on top — continuous, no cut.
 * Hand drag drives the same motion curve as autoplay; release finishes with momentum.
 */
export default function HomeHeroCardStack({
  cards,
  width: cardW,
  height: cardH,
  peek = 16,
  isDark,
  onFrontPress,
  autoplay = true,
  autoplayInterval = AUTOPLAY_MS,
}) {
  const n = cards.length;
  const accent = useHomeHeroAccent();
  const localFront = useSharedValue(0);
  const localProgress = useSharedValue(0);
  const localDirection = useSharedValue(1);
  const frontIndex = accent?.frontIndex ?? localFront;
  const progress = accent?.progress ?? localProgress;
  const direction = accent?.direction ?? localDirection;
  const locked = useSharedValue(false);
  const dragStart = useSharedValue(0);
  const userPaused = useRef(false);
  const screenFocused = useRef(true);
  const timerRef = useRef(null);
  const advanceAutoRef = useRef(null);

  /** Distance (px) that maps to a full card advance — ~half card feels natural. */
  const swipeDistance = Math.max(140, cardW * 0.52);

  useEffect(() => {
    if (accent?.cardCount) accent.cardCount.value = n;
  }, [accent, n]);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleNext = useCallback(
    (delay) => {
      clearTimer();
      if (!autoplay || n < 2) return;
      if (!screenFocused.current) return;
      const interval = delay ?? cards[frontIndex.value]?.autoplayInterval ?? autoplayInterval;
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        advanceAutoRef.current?.();
      }, interval);
    },
    [autoplay, autoplayInterval, cards, clearTimer, frontIndex, n],
  );

  const unlockAutoplay = useCallback(() => {
    userPaused.current = false;
    scheduleNext();
  }, [scheduleNext]);

  const commitFront = useCallback(
    (dir) => {
      "worklet";
      if (dir > 0) {
        frontIndex.value = (frontIndex.value + 1) % n;
      } else {
        frontIndex.value = (frontIndex.value - 1 + n) % n;
      }
      progress.value = 0;
      dragStart.value = 0;
      locked.value = false;
      runOnJS(unlockAutoplay)();
    },
    [dragStart, frontIndex, locked, n, progress, unlockAutoplay],
  );

  const finishAutoplay = useCallback(
    (dir) => {
      "worklet";
      locked.value = true;
      direction.value = dir;
      // Always start from 0 so withTiming(1) reliably fires its callback.
      progress.value = 0;
      progress.value = withTiming(1, AUTOPLAY_SETTLE, (done) => {
        if (!done) {
          locked.value = false;
          progress.value = 0;
          runOnJS(scheduleNext)(800);
          return;
        }
        commitFront(dir);
      });
    },
    [commitFront, direction, locked, progress, scheduleNext],
  );

  const finishFromDrag = useCallback(
    (to, dir, velocityX) => {
      "worklet";
      locked.value = true;
      direction.value = dir;
      const v = (-velocityX / swipeDistance) * (dir >= 0 ? 1 : -1);
      progress.value = withSpring(
        to,
        { ...DRAG_SPRING, velocity: Math.max(-2.5, Math.min(2.5, v)) },
        (done) => {
          if (!done) {
            locked.value = false;
            progress.value = 0;
            runOnJS(scheduleNext)(800);
            return;
          }
          if (to >= 1) {
            commitFront(dir);
          } else {
            progress.value = 0;
            dragStart.value = 0;
            locked.value = false;
            runOnJS(scheduleNext)();
          }
        },
      );
    },
    [commitFront, direction, dragStart, locked, progress, scheduleNext, swipeDistance],
  );

  const advanceAuto = useCallback(() => {
    if (!autoplay || n < 2) return;
    if (!screenFocused.current) return;
    if (userPaused.current) {
      scheduleNext(1000);
      return;
    }

    // Recover if a previous animation left us mid-flip or locked.
    const p = progress.value;
    const isLocked = locked.value;
    if (isLocked || p > 0.02) {
      if (p >= 0.92) {
        // Almost done — force commit so we never sit on the same card.
        cancelAnimation(progress);
        locked.value = false;
        progress.value = 0;
        frontIndex.value = (frontIndex.value + 1) % n;
        scheduleNext();
        return;
      }
      // Still animating — retry shortly instead of waiting a full interval.
      scheduleNext(450);
      return;
    }

    finishAutoplay(1);
  }, [autoplay, finishAutoplay, frontIndex, locked, n, progress, scheduleNext]);

  advanceAutoRef.current = advanceAuto;

  const armTimer = useCallback(() => {
    userPaused.current = false;
    scheduleNext();
  }, [scheduleNext]);

  const pauseAutoplay = useCallback(() => {
    userPaused.current = true;
    clearTimer();
  }, [clearTimer]);

  const resumeAutoplaySoon = useCallback(() => {
    userPaused.current = false;
    scheduleNext();
  }, [scheduleNext]);

  useFocusEffect(
    useCallback(() => {
      screenFocused.current = true;
      armTimer();
      return () => {
        screenFocused.current = false;
        clearTimer();
      };
    }, [armTimer, clearTimer]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        clearTimer();
        return;
      }
      if (screenFocused.current) armTimer();
    });
    return () => sub.remove();
  }, [armTimer, clearTimer]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .activeOffsetX([-10, 10])
      .failOffsetY([-40, 40])
      .onBegin(() => {
        runOnJS(pauseAutoplay)();
        // Take over mid-autoplay so the finger always owns the stack.
        cancelAnimation(progress);
        locked.value = false;
        dragStart.value = progress.value * (direction.value >= 0 ? 1 : -1);
      })
      .onUpdate((e) => {
        if (n < 2) return;
        // Finger → progress (same curve the cards already use).
        const raw = dragStart.value + -e.translationX / swipeDistance;
        if (raw >= 0) {
          direction.value = 1;
          progress.value = Math.min(1, raw);
        } else {
          direction.value = -1;
          progress.value = Math.min(1, -raw);
        }
      })
      .onEnd((e) => {
        if (n < 2) {
          runOnJS(resumeAutoplaySoon)();
          return;
        }
        const dir = direction.value;
        const projected =
          progress.value + Math.abs(e.velocityX) / swipeDistance * 0.18;
        const shouldComplete =
          progress.value > 0.22 ||
          projected > 0.45 ||
          (dir > 0 ? e.velocityX < -650 : e.velocityX > 650);

        if (shouldComplete) {
          finishFromDrag(1, dir, e.velocityX);
        } else {
          locked.value = true;
          progress.value = withSpring(0, BACK_SPRING, (done) => {
            if (done) {
              dragStart.value = 0;
              locked.value = false;
            } else {
              locked.value = false;
            }
          });
        }
        runOnJS(resumeAutoplaySoon)();
      });

    const tap = Gesture.Tap().onEnd(() => {
      runOnJS(pauseAutoplay)();
      if (locked.value) {
        runOnJS(resumeAutoplaySoon)();
        return;
      }
      if (n < 2) {
        if (onFrontPress) runOnJS(onFrontPress)();
        runOnJS(resumeAutoplaySoon)();
        return;
      }
      finishAutoplay(1);
      runOnJS(resumeAutoplaySoon)();
    });

    const longPress = Gesture.LongPress()
      .minDuration(450)
      .onStart(() => {
        runOnJS(pauseAutoplay)();
        if (onFrontPress) runOnJS(onFrontPress)();
      })
      .onFinalize(() => {
        runOnJS(resumeAutoplaySoon)();
      });

    return Gesture.Exclusive(pan, longPress, tap);
  }, [
    direction,
    dragStart,
    finishAutoplay,
    finishFromDrag,
    locked,
    n,
    onFrontPress,
    pauseAutoplay,
    progress,
    resumeAutoplaySoon,
    swipeDistance,
  ]);

  return (
    <GestureDetector gesture={gesture}>
      <View
        style={{ height: cardH + peek * 1.4, marginBottom: 4 }}
        accessibilityRole="adjustable"
        accessibilityLabel="Home hero cards"
        accessibilityHint="Swipe to change cards"
      >
        {cards.map((card, cardIndex) => (
          <HeroCard
            key={card.key}
            card={card}
            cardIndex={cardIndex}
            n={n}
            cardW={cardW}
            cardH={cardH}
            peek={peek}
            isDark={isDark}
            frontIndex={frontIndex}
            progress={progress}
            direction={direction}
          />
        ))}
      </View>
    </GestureDetector>
  );
}

function HeroCard({
  card,
  cardIndex,
  n,
  cardW,
  cardH,
  peek,
  isDark,
  frontIndex,
  progress,
  direction,
}) {
  const style = useAnimatedStyle(() => {
    const front = frontIndex.value;
    const p = progress.value;
    const dir = direction.value;

    const curSlot = (cardIndex - front + n) % n;
    const nextFront = dir > 0 ? (front + 1) % n : (front - 1 + n) % n;
    const nextSlot = (cardIndex - nextFront + n) % n;

    // Linear in progress — autoplay eases `progress` over time; drag maps finger → progress.
    // Avoid a second travel curve (that made hand scrubbing feel sticky / unnatural).
    const slot = interpolate(p, [0, 1], [curSlot, nextSlot], Extrapolation.CLAMP);

    const scale = interpolate(
      slot,
      [0, 1, 2, 3],
      [1, 0.962, 0.925, 0.895],
      Extrapolation.CLAMP
    );
    const ty = interpolate(
      slot,
      [0, 1, 2, 3],
      [0, peek, peek * 1.85, peek * 2.5],
      Extrapolation.CLAMP
    );
    const rot = interpolate(
      slot,
      [0, 1, 2, 3],
      [0, -1.2, -2.4, -3.4],
      Extrapolation.CLAMP
    );

    const departingFront =
      curSlot === 0 && (nextSlot === n - 1 || nextSlot === 1);
    const arrivingFront = nextSlot === 0 && curSlot !== 0;

    let tx = 0;
    if (departingFront) {
      tx = interpolate(
        p,
        [0, 0.22, 0.48, 0.72, 1],
        [0, cardW * 0.24, cardW * 0.18, cardW * 0.06, 0],
        Extrapolation.CLAMP
      );
    } else if (arrivingFront) {
      tx = interpolate(
        p,
        [0, 0.35, 0.7, 1],
        [0, -cardW * 0.035, -cardW * 0.01, 0],
        Extrapolation.CLAMP
      );
    }

    const baseZ = (n - slot) * 20;
    let bias = 0;
    if (departingFront) {
      bias = interpolate(p, [0, 0.4, 0.65, 1], [0, -10, -6, 0], Extrapolation.CLAMP);
    } else if (arrivingFront) {
      bias = interpolate(p, [0, 0.4, 0.65, 1], [0, 10, 6, 0], Extrapolation.CLAMP);
    }

    return {
      zIndex: Math.round(baseZ + bias),
      transform: [
        { translateY: ty },
        { translateX: tx },
        { scale },
        { rotateZ: `${rot}deg` },
      ],
    };
  });

  return (
    <Animated.View
      style={[
        styles.card,
        {
          width: cardW,
          height: cardH,
          borderWidth: isDark ? 1 : 0,
          borderColor: isDark ? "#2A2A2E" : "transparent",
          backgroundColor: isDark ? "#111827" : "#0B1220",
        },
        style,
      ]}
    >
      {card.video ? (
        <HeroCardVideo source={card.video} cardIndex={cardIndex} frontIndex={frontIndex} />
      ) : (
        <ExpoImage
          source={card.image}
          style={StyleSheet.absoluteFillObject}
          contentFit="cover"
          contentPosition="center"
          cachePolicy="memory-disk"
          recyclingKey={`home-hero-stack-${card.key}`}
          transition={0}
        />
      )}
    </Animated.View>
  );
}

function HeroCardVideo({ source, cardIndex, frontIndex }) {
  const [isFront, setIsFront] = useState(false);
  const isFocused = useIsFocused();
  const videoTime = useHomeHeroAccent()?.videoTime;
  const player = useVideoPlayer(source, (videoPlayer) => {
    videoPlayer.muted = true;
  });

  useAnimatedReaction(
    () => frontIndex.value === cardIndex,
    (isFrontCard, wasFrontCard) => {
      if (isFrontCard !== wasFrontCard) runOnJS(setIsFront)(isFrontCard);
    },
  );

  useLayoutEffect(() => {
    if (!isFront || !isFocused) return;

    player.currentTime = 0;
    const timeSubscription = videoTime
      ? player.addListener("timeUpdate", ({ currentTime }) => {
          videoTime.value = currentTime;
        })
      : null;
    if (videoTime) {
      videoTime.value = 0;
      player.timeUpdateEventInterval = 0.125;
    }
    if (AppState.currentState === "active" || AppState.currentState == null) player.play();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") player.play();
      else player.pause();
    });

    return () => {
      sub.remove();
      timeSubscription?.remove();
      if (videoTime) {
        player.timeUpdateEventInterval = 0;
        videoTime.value = 0;
      }
      player.pause();
    };
  }, [isFocused, isFront, player, videoTime]);

  return (
    <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
      <VideoView
        player={player}
        style={styles.video}
        contentFit="cover"
        surfaceType="textureView"
        nativeControls={false}
        playsInline
      />
    </View>
  );
}

const styles = StyleSheet.create({
  video: {
    width: "100%",
    height: "100%",
  },
  card: {
    position: "absolute",
    top: 0,
    left: 0,
    borderRadius: 28,
    overflow: "hidden",
    // Stacked elevations on Android are a major Home scroll bottleneck
    shadowColor: "#000",
    shadowOpacity: 0.22,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 0,
  },
});
