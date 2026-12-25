import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { fonts } from "@/constants/typography";

function formatPlace(place) {
  if (!place) return "";
  const parts = [
    place.district || place.subregion || place.name,
    place.city || place.region,
  ]
    .map((p) => String(p || "").trim())
    .filter(Boolean);
  const unique = [...new Set(parts)];
  return unique.join(", ");
}

export default function PlayingAreaPicker({ value, onChange, disabled, onSubmitEditing }) {
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");

  const handleUseCurrentLocation = async () => {
    if (locating || disabled) return;
    setLocating(true);
    setError("");
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        setError("Location permission was denied. You can enter your playing area below.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const [place] = await Location.reverseGeocodeAsync({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });
      const label = formatPlace(place);
      if (label) {
        onChange(label);
      } else {
        setError("Couldn't detect your area name. Please type it manually below.");
      }
    } catch {
      setError("Couldn't get your current location. Please type your area manually.");
    } finally {
      setLocating(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Use current location"
        disabled={locating || disabled}
        onPress={handleUseCurrentLocation}
        style={({ pressed }) => [styles.gpsButton, pressed && styles.pressed]}
      >
        <View style={styles.gpsIcon}>
          {locating ? (
            <ActivityIndicator size="small" color="#2F5A1F" />
          ) : (
            <Ionicons name="locate" size={20} color="#2F5A1F" />
          )}
        </View>
        <View style={styles.gpsCopy}>
          <Text style={styles.gpsTitle}>
            {locating ? "Detecting your location…" : "Use current location"}
          </Text>
          <Text style={styles.gpsSubtitle}>
            Automatically fill your area using GPS
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color="#365624" />
      </Pressable>

      {!!error && (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {error}
        </Text>
      )}

      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>or enter manually</Text>
        <View style={styles.dividerLine} />
      </View>

      <View style={styles.inputWrap}>
        <Ionicons name="location-outline" size={19} color="#526055" style={styles.inputIcon} />
        <TextInput
          accessibilityLabel="Preferred playing area"
          editable={!disabled}
          value={value}
          onChangeText={(text) => {
            setError("");
            onChange(text);
          }}
          placeholder="e.g. Indiranagar, Bengaluru"
          placeholderTextColor="#647067"
          returnKeyType="next"
          onSubmitEditing={onSubmitEditing}
          style={styles.input}
        />
        {!!value && !disabled ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear location"
            onPress={() => onChange("")}
            style={styles.clearBtn}
          >
            <Ionicons name="close-circle" size={18} color="#7A867D" />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 14 },
  gpsButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#CFE0C8",
    backgroundColor: "#EDF9E7",
  },
  gpsIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "#DCF2D0",
    alignItems: "center",
    justifyContent: "center",
  },
  gpsCopy: { flex: 1 },
  gpsTitle: { color: "#081126", fontFamily: fonts.semiBold, fontSize: 15 },
  gpsSubtitle: { color: "#4D5D51", fontFamily: fonts.medium, fontSize: 13, marginTop: 2 },
  errorText: { color: "#B42318", fontFamily: fonts.semiBold, fontSize: 13 },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 2 },
  dividerLine: { flex: 1, height: 1, backgroundColor: "#E6ECE3" },
  dividerText: { color: "#6B7280", fontFamily: fonts.medium, fontSize: 13 },
  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 56,
    paddingHorizontal: 14,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#D8E0D7",
    backgroundColor: "#F6F8F5",
  },
  inputIcon: { marginRight: 10 },
  input: {
    flex: 1,
    color: "#081126",
    fontFamily: fonts.medium,
    fontSize: 16,
    paddingVertical: 12,
  },
  clearBtn: { padding: 4 },
  pressed: { opacity: 0.75 },
});
