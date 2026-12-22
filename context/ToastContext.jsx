import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { fonts } from "@/constants/typography";

const DURATION = 3500; // ms a toast stays visible

const COAL_BG = "#18181B";

const VARIANTS = {
  success: { icon: "checkmark-circle", iconColor: "#22C55E", badgeBg: "rgba(34, 197, 94, 0.16)" },
  error:   { icon: "alert-circle",     iconColor: "#EF4444", badgeBg: "rgba(239, 68, 68, 0.16)" },
  info:    { icon: "information-circle", iconColor: "#60A5FA", badgeBg: "rgba(96, 165, 250, 0.16)" },
  warning: { icon: "warning",          iconColor: "#F59E0B", badgeBg: "rgba(245, 158, 11, 0.16)" },
};

const ToastContext = createContext(null);

let _toastRef = null;

/**
 * Call showToast from anywhere — no hook needed, no prop drilling.
 *   showToast("Saved!", "success")           // bottom (default)
 *   showToast("Recording saved", "success", "top")  // slides in from top
 */
export function showToast(message, type = "info", position = "bottom") {
  _toastRef?.show(message, type, position);
}

export function ToastProvider({ children }) {
  const insets = useSafeAreaInsets();
  const [toasts, setToasts] = useState([]);
  const timers = useRef({});

  const show = useCallback((message, type = "info", position = "bottom") => {
    const id = Date.now().toString();
    const anim = new Animated.Value(0);

    setToasts((prev) => [...prev, { id, message, type, position, anim }]);

    Animated.spring(anim, {
      toValue: 1,
      useNativeDriver: true,
      friction: 8,
      tension: 60,
    }).start();

    timers.current[id] = setTimeout(() => dismiss(id, anim), DURATION);
  }, []);

  const dismiss = useCallback((id, anim) => {
    clearTimeout(timers.current[id]);
    delete timers.current[id];
    Animated.timing(anim, {
      toValue: 0,
      duration: 220,
      useNativeDriver: true,
    }).start(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    });
  }, []);

  // Expose imperative `show` so the module-level `showToast` can reach it
  _toastRef = { show };

  const topToasts    = toasts.filter((t) => t.position === "top");
  const bottomToasts = toasts.filter((t) => t.position !== "top");

  const renderToast = ({ id, message, type, anim, position }) => {
    const v = VARIANTS[type] || VARIANTS.info;
    const isTop = position === "top";
    return (
      <Animated.View
        key={id}
        style={[
          S.toast,
          { backgroundColor: COAL_BG },
          {
            opacity: anim,
            transform: [
              {
                translateY: anim.interpolate({
                  inputRange: [0, 1],
                  outputRange: [isTop ? -40 : 20, 0],
                }),
              },
            ],
          },
        ]}
      >
        <View style={[S.iconWrap, { backgroundColor: v.badgeBg }]}>
          <Ionicons name={v.icon} size={18} color={v.iconColor} />
        </View>
        <Text style={S.text} numberOfLines={3}>
          {message}
        </Text>
        <TouchableOpacity
          onPress={() => dismiss(id, anim)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityLabel="Dismiss notification"
          accessibilityRole="button"
          style={S.closeBtn}
        >
          <Ionicons name="close" size={16} color="rgba(255,255,255,0.65)" />
        </TouchableOpacity>
      </Animated.View>
    );
  };

  return (
    <ToastContext.Provider value={{ show }}>
      {children}

      {/* Top toasts — slide down from top */}
      {topToasts.length > 0 && (
        <View
          style={[S.container, { top: insets.top + 12 }]}
          pointerEvents="box-none"
        >
          {topToasts.map(renderToast)}
        </View>
      )}

      {/* Bottom toasts — slide up from bottom (default) */}
      {bottomToasts.length > 0 && (
        <View
          style={[S.container, { bottom: insets.bottom + 80 }]}
          pointerEvents="box-none"
        >
          {bottomToasts.map(renderToast)}
        </View>
      )}
    </ToastContext.Provider>
  );
}

/** Hook for components that prefer the hook API over the module-level function */
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

const S = StyleSheet.create({
  container: {
    position: "absolute",
    left: 16,
    right: 16,
    gap: 8,
    zIndex: 9999,
  },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    shadowColor: "#000",
    shadowOpacity: 0.32,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  iconWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 14,
    fontFamily: fonts.semiBold,
    lineHeight: 20,
    letterSpacing: -0.1,
  },
  closeBtn: {
    padding: 4,
    borderRadius: 8,
  },
});
