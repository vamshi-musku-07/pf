import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Alert, Text, TouchableOpacity, View } from "react-native";

import useHealthActivity from "@/hooks/useHealthActivity";

export default function HealthSettingsRow({ T, isDark, headingStyle }) {
  const router = useRouter();
  const health = useHealthActivity({ days: 1 });
  const { status, reason, providerName } = health;

  if (status === "loading" || (status === "unavailable" && reason === "unsupported")) return null;

  const connected = status === "connected";
  const subtitle = connected
    ? `Connected to ${providerName}`
    : status === "unavailable"
      ? "Install Health Connect to link your watch"
      : `Not connected · tap to link ${providerName}`;

  const onPress = () => {
    if (!connected) {
      router.push("/activity");
      return;
    }
    Alert.alert("Connected Health & Watch", `PlayFlash reads your activity from ${providerName}.`, [
      { text: "Open Activity", onPress: () => router.push("/activity") },
      { text: "Manage permissions", onPress: health.openSettings },
      {
        text: "Disconnect",
        style: "destructive",
        onPress: () =>
          Alert.alert(
            "Disconnect watch?",
            `PlayFlash will stop reading data and clear cached activity. To fully revoke access, also remove PlayFlash in ${providerName}.`,
            [
              { text: "Cancel", style: "cancel" },
              { text: "Disconnect", style: "destructive", onPress: health.disconnect },
            ],
          ),
      },
      { text: "Close", style: "cancel" },
    ]);
  };

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.85}
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 14,
        paddingVertical: 14,
        gap: 12,
        borderBottomWidth: 1,
        borderBottomColor: T.borderSubtle,
      }}
    >
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 10,
          backgroundColor: connected ? (isDark ? "rgba(0,182,101,0.2)" : "#E9F9F0") : T.surfaceAlt,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons name="watch" size={20} color={connected ? "#00B665" : T.textMuted} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={headingStyle}>Connected Health & Watch</Text>
        <Text style={{ fontSize: 12, color: T.textMuted, marginTop: 1 }}>{subtitle}</Text>
      </View>
      {connected ? (
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: 999,
            backgroundColor: isDark ? "rgba(0,182,101,0.2)" : "#E9F9F0",
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: "700", color: "#00B665" }}>ON</Text>
        </View>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={T.textMuted} />
    </TouchableOpacity>
  );
}
