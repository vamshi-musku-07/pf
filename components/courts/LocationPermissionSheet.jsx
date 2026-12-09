import { useMemo } from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDragToDismiss } from "./useDragToDismiss";
import { useHomeTheme } from "./usePlayTheme";
import Text, { FONT } from "./PlayText";

const HERO = require("../../assets/images/location/permission-hero.png");
export default function LocationPermissionSheet({
  visible,
  busy = false,
  onAllow,
  onManual,
  onClose,
}) {
  const insets = useSafeAreaInsets();
  const { isDark } = useHomeTheme();
  const dismiss = onClose || onManual;
  const { dragStyle, panHandlers } = useDragToDismiss(visible, dismiss);

  const theme = useMemo(
    () =>
      isDark
        ? {
            sheet: "#1C1C1E",
            title: "#FFFFFF",
            body: "#A1A1AA",
            primaryBtn: "#FFFFFF",
            primaryText: "#111111",
            link: "#FFFFFF",
            handle: "rgba(255,255,255,0.22)",
          }
        : {
            sheet: "#FFFFFF",
            title: "#111827",
            body: "#6B7280",
            primaryBtn: "#111111",
            primaryText: "#FFFFFF",
            link: "#111827",
            handle: "rgba(17,24,39,0.18)",
          },
    [isDark]
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={dismiss}
    >
      <View style={styles.root}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.sheet,
              paddingBottom: Math.max(insets.bottom, 18) + 8,
            },
            !isDark && styles.sheetLightShadow,
            dragStyle,
          ]}
          {...panHandlers}
        >
          <View style={[styles.handle, { backgroundColor: theme.handle }]} />

          <Image source={HERO} style={styles.hero} resizeMode="contain" />

          <Text style={[styles.title, { color: theme.title, fontFamily: FONT.heading }]}>
            Discover the best courts{"\n"}happening around you
          </Text>
          <Text style={[styles.body, { color: theme.body, fontFamily: FONT.body }]}>
            Allow location permissions for best{"\n"}recommendations around you
          </Text>

          <Pressable
            onPress={onAllow}
            disabled={busy}
            style={[styles.primaryBtn, { backgroundColor: theme.primaryBtn }]}
            className="active:opacity-90"
          >
            {busy ? (
              <ActivityIndicator color={theme.primaryText} />
            ) : (
              <Text
                style={[
                  styles.primaryText,
                  { color: theme.primaryText, fontFamily: FONT.bodyBold },
                ]}
              >
                Allow location access
              </Text>
            )}
          </Pressable>

          <Pressable
            onPress={onManual}
            disabled={busy}
            style={styles.manualBtn}
            className="active:opacity-70"
          >
            <Text
              style={[
                styles.manualText,
                { color: theme.link, fontFamily: FONT.bodySemi },
              ]}
            >
              Enter location manually
            </Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 10,
    alignItems: "center",
    width: "100%",
  },
  sheetLightShadow: {
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 999,
    marginBottom: 8,
  },
  hero: {
    width: "78%",
    height: 168,
    marginTop: 4,
    marginBottom: 6,
    backgroundColor: "transparent",
  },
  title: {
    marginTop: 4,
    fontSize: 22,
    lineHeight: 28,
    textAlign: "center",
  },
  body: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  primaryBtn: {
    marginTop: 20,
    width: "100%",
    height: 54,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: {
    fontSize: 16,
  },
  manualBtn: {
    marginTop: 16,
    paddingVertical: 8,
  },
  manualText: {
    fontSize: 15,
    textDecorationLine: "underline",
  },
});
