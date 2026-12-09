import { useLayoutEffect, useRef } from "react";
import { Animated, PanResponder } from "react-native";

const DISMISS_DISTANCE = 90;

function shouldDrag(gesture) {
  return gesture.dy > 10 && Math.abs(gesture.dy) > Math.abs(gesture.dx);
}

export function useDragToDismiss(visible, onDismiss) {
  const translateY = useRef(new Animated.Value(0)).current;
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useLayoutEffect(() => {
    if (visible) translateY.setValue(0);
  }, [visible, translateY]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gesture) => shouldDrag(gesture),
      onMoveShouldSetPanResponderCapture: (_, gesture) => shouldDrag(gesture),
      onPanResponderMove: (_, gesture) => {
        translateY.setValue(Math.max(0, gesture.dy));
      },
      onPanResponderRelease: (_, gesture) => {
        const shouldClose = gesture.dy > DISMISS_DISTANCE || gesture.vy > 0.9;
        if (shouldClose) {
          Animated.timing(translateY, {
            toValue: 640,
            duration: 180,
            useNativeDriver: true,
          }).start(({ finished }) => {
            if (finished) onDismissRef.current?.();
          });
          return;
        }
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          speed: 20,
          bounciness: 0,
        }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: true,
          speed: 20,
          bounciness: 0,
        }).start();
      },
    })
  ).current;

  return {
    dragStyle: { transform: [{ translateY }] },
    panHandlers: panResponder.panHandlers,
  };
}
