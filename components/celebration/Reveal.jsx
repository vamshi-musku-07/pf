import Animated, { useAnimatedStyle } from "react-native-reanimated";
import { progress, settle } from "./motion";

/**
 * @param {{time: import("react-native-reanimated").SharedValue<number>, start: number,
 *   duration?: number, distance?: number, children: import("react").ReactNode,
 *   style?: import("react-native").StyleProp<import("react-native").ViewStyle>}} props
 */
export default function Reveal({ time, start, duration = 0.56, distance = 14, style, children }) {
  const entrance = useAnimatedStyle(() => ({
    opacity: progress(time.value, start, start + duration * 0.65),
    transform: [{ translateY: distance * (1 - settle(time.value, start, duration)) }],
  }));
  return <Animated.View style={[style, entrance]}>{children}</Animated.View>;
}
