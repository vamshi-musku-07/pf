import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Haptics from "expo-haptics";
import { useNavigation } from "@react-navigation/native";
import { colors } from "@/constants/theme";
import { fonts } from "@/constants/typography";

export const MatchContext = createContext(null);
export const useMatch = () => useContext(MatchContext);
export const lime = colors.appGreen;
export const ink = colors.foreground;
export const row = { flexDirection: "row", alignItems: "center" };
export const spread = { ...row, justifyContent: "space-between" };
export const grow = { flex: 1 };
const JAKARTA_FACES = {
  regular: "jakarta",
  medium: "jakartaMedium",
  semiBold: "jakartaSemiBold",
  bold: "jakartaBold",
  extraBold: "jakartaExtraBold",
};

export function T({ children, size = 14, face = "medium", dim, style, color, ...props }) {
  const { theme } = useMatch();
  const resolvedFace = JAKARTA_FACES[face] || face;
  return (
    <Text
      {...props}
      style={[
        { fontSize: size, fontFamily: fonts[resolvedFace], color: color || (dim ? theme.textDim : theme.text) },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export function Heading({ children, size = 22, style }) {
  return (
    <T size={size} face="jakarta" style={[{ letterSpacing: -0.5 }, style]}>
      {children}
    </T>
  );
}
export function Section({ children, right = null }) {
  return (
    <View style={[spread, { marginTop: 10, gap: 10 }]}>
      <Heading size={18} style={{ flexShrink: 1 }}>
        {children}
      </Heading>
      {right}
    </View>
  );
}
export function Icon({ name, size = 21, color }) {
  const { theme } = useMatch();
  return <Ionicons name={name} size={size} color={color || theme.text} />;
}
export function Tap({ children, onPress, style, disabled, label, selected, ...props }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [style, { opacity: disabled ? 0.52 : pressed ? 0.64 : 1 }]}
      {...props}
    >
      {children}
    </Pressable>
  );
}
export function Button({
  children,
  onPress,
  kind = "primary",
  small = false,
  disabled = false,
  busy = false,
  icon = null,
  style = null,
}) {
  const { theme } = useMatch();
  const primary = kind === "primary",
    link = kind === "link";
  const color = primary ? ink : kind === "danger" ? theme.dangerText : theme.text;
  return (
    <Tap
      onPress={onPress}
      disabled={disabled || busy}
      style={[
        row,
        {
          backgroundColor: primary ? lime : link ? "transparent" : theme.surfaceAlt,
          borderRadius: small ? 11 : 15,
          minHeight: small ? 41 : 52,
          paddingHorizontal: link ? 5 : small ? 12 : 17,
          justifyContent: "center",
          gap: 6,
        },
        style,
      ]}
      hitSlop={small ? 3 : 0}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : icon ? (
        <Icon name={icon} size={small ? 15 : 19} color={color} />
      ) : null}
      <T
        size={small ? 13 : 16}
        face={small ? "bold" : "extraBold"}
        color={color}
        style={{ textAlign: "center", flexShrink: 1 }}
      >
        {children}
      </T>
    </Tap>
  );
}
export function Photo({ person, size = 54, radius = size / 2 }) {
  const { theme, reduced } = useMatch();
  return (
    <Image
      source={person.photo}
      transition={reduced ? 0 : 170}
      contentFit="cover"
      style={{ width: size, height: size, borderRadius: radius, backgroundColor: theme.surfaceAlt }}
    />
  );
}
export function Line() {
  const { theme } = useMatch();
  return <View style={{ height: 1, backgroundColor: theme.border }} />;
}
export function Field({ label, value, onChangeText, ...props }) {
  const { theme } = useMatch();
  return (
    <View style={{ gap: 7 }}>
      {label && <T face="bold">{label}</T>}
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholderTextColor={theme.textDim}
        style={{
          color: theme.text,
          fontFamily: fonts.medium,
          fontSize: 15,
          padding: 13,
          minHeight: 48,
          backgroundColor: theme.surfaceAlt,
          borderRadius: 12,
        }}
        {...props}
      />
    </View>
  );
}
export function Options({ title, values, value, onChange, format = String }) {
  const { theme } = useMatch();
  return (
    <View style={{ gap: 8 }}>
      {title && <T face="bold">{title}</T>}
      <View style={[row, { flexWrap: "wrap", gap: 7 }]}>
        {values.map((v) => (
          <Tap
            key={v}
            onPress={() => onChange(v)}
            selected={v === value}
            hitSlop={2}
            style={{
              backgroundColor: value === v ? theme.text : theme.surfaceAlt,
              paddingHorizontal: 13,
              minHeight: 41,
              justifyContent: "center",
              borderRadius: 10,
            }}
          >
            <T face="semiBold" color={value === v ? theme.surface : theme.text} size={13}>
              {format(v)}
            </T>
          </Tap>
        ))}
      </View>
    </View>
  );
}
export function Tabs({ values, value, onChange }) {
  const { theme } = useMatch();
  const { width } = useWindowDimensions();
  return (
    <View style={[spread, { borderBottomColor: theme.border, borderBottomWidth: 1 }]}>
      {values.map((v) => (
        <Tap
          key={v}
          selected={v === value}
          onPress={() => onChange(v)}
          style={{
            minHeight: 49,
            alignItems: "center",
            justifyContent: "center",
            borderBottomWidth: 3,
            borderBottomColor: v === value ? lime : "transparent",
          }}
        >
          <T face="bold" size={width < 365 ? 12 : 14} dim={value !== v}>
            {v}
          </T>
        </Tap>
      ))}
    </View>
  );
}
export function Header({ title, back, right = null, subtitle = null }) {
  const navigation = useNavigation();
  const { theme } = useMatch();
  return (
    <View style={[row, { paddingRight: 16, paddingLeft: 16, minHeight: 64, gap: 12 }]}>
      <Tap
        label="Back"
        onPress={back || (() => navigation.goBack())}
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: theme.surfaceAlt,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Icon name="arrow-back" size={24} />
      </Tap>
      <View style={grow}>
        <T face="scoreDisplay" size={26} style={{ letterSpacing: 0.5 }}>
          {title}
        </T>
        {subtitle}
      </View>
      {right}
    </View>
  );
}
export function Page({ title, children, footer = null, right = null, back, center = false }) {
  const { theme } = useMatch();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.surface }}>
      <KeyboardAvoidingView
        style={{ flex: 1, width: "100%", maxWidth: 680, alignSelf: "center" }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <Header title={title} right={right} back={back} />
        <ScrollView
          bounces={false}
          overScrollMode="never"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: 20,
            gap: 17,
            flexGrow: 1,
            justifyContent: center ? "center" : "flex-start",
          }}
        >
          {children}
        </ScrollView>
        {!!footer && (
          <View
            style={{
              paddingHorizontal: 20,
              paddingVertical: 10,
              borderTopWidth: 1,
              borderColor: theme.border,
              gap: 7,
            }}
          >
            {footer}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Sheet({ title, onClose, children, footer = null }) {
  const { theme, reduced } = useMatch();
  const { height } = useWindowDimensions();
  const y = useRef(new Animated.Value(0)).current;
  const handle = PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 4,
    onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => {
      if (g.dy > 70 || g.vy > 1) onClose();
      else Animated.timing(y, { toValue: 0, duration: reduced ? 0 : 155, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => y.setValue(0),
  });
  return (
    <Modal visible transparent animationType={reduced ? "none" : "slide"} onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1, justifyContent: "flex-end", backgroundColor: theme.overlay }}
      >
        <Pressable accessibilityLabel="Dismiss" onPress={onClose} style={{ flex: 1 }} />
        <Animated.View
          style={{
            maxHeight: height * 0.89,
            width: "100%",
            maxWidth: 680,
            alignSelf: "center",
            backgroundColor: theme.surface,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            paddingHorizontal: 20,
            transform: [{ translateY: y }],
          }}
        >
          <SafeAreaView edges={["bottom"]} style={{ flexShrink: 1, paddingBottom: 14 }}>
            <View {...handle.panHandlers} style={{ paddingTop: 10 }}>
              <View
                style={{
                  width: 44,
                  height: 4,
                  borderRadius: 2,
                  alignSelf: "center",
                  backgroundColor: theme.border,
                }}
              />
              <View style={spread}>
                <Heading>{title}</Heading>
                <Tap label="Close" onPress={onClose} style={{ padding: 12 }}>
                  <Icon name="close" />
                </Tap>
              </View>
            </View>
            <ScrollView
              bounces={false}
              overScrollMode="never"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 18, paddingVertical: 14 }}
            >
              {children}
            </ScrollView>
            {footer}
          </SafeAreaView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function useAction() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const run = async (fn, done) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const result = await fn();
      if (live.current) done?.(result);
    } catch (error) {
      if (live.current) Alert.alert("Find a Match", error.message);
    } finally {
      lock.current = false;
      if (live.current) setBusy(false);
    }
  };
  return { busy, run };
}
export const pulse = () => {
  if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
};
export function Empty({ title, children }) {
  return (
    <View style={{ alignItems: "center", gap: 13, paddingVertical: 30 }}>
      <Icon size={28} name="search-outline" />
      <Heading style={{ textAlign: "center" }}>{title}</Heading>
      {children}
    </View>
  );
}
