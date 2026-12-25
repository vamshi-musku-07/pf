import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { fonts } from "@/constants/typography";
import { ensurePhotoLibraryAccess } from "@/lib/photoLibraryAccess";
import { DEFAULT_PROFILE_IMAGE, PRESET_PROFILE_IMAGES } from "@/lib/profileImageUpload";

const COLLAPSED_PRESETS = 10;

/** `value` is null or `{ uri?, mimeType?, assetModule?, presetKey?, existing? }`. */
export default function ProfilePhotoPicker({ value, onChange, disabled }) {
  const [showAll, setShowAll] = useState(false);
  const presets = showAll ? PRESET_PROFILE_IMAGES : PRESET_PROFILE_IMAGES.slice(0, COLLAPSED_PRESETS);
  const source = value?.assetModule || (value?.uri ? { uri: value.uri } : DEFAULT_PROFILE_IMAGE);

  const pickFromGallery = async () => {
    const allowed = await ensurePhotoLibraryAccess();
    if (!allowed) {
      Alert.alert("Permission needed", "Please allow access to your photo library.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: "images",
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });
    const asset = result.canceled ? null : result.assets?.[0];
    if (asset) onChange({ uri: asset.uri, mimeType: asset.mimeType || "image/jpeg" });
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={value ? "Change profile photo" : "Choose profile photo"}
        disabled={disabled}
        onPress={pickFromGallery}
        style={({ pressed }) => [styles.avatarRing, value && styles.avatarRingSelected, pressed && styles.pressed]}
      >
        <Image source={source} style={styles.avatar} contentFit="cover" transition={150} />
        <View style={styles.cameraBadge}>
          <Ionicons name="camera" size={17} color="#081126" />
        </View>
      </Pressable>

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          disabled={disabled}
          onPress={pickFromGallery}
          style={({ pressed }) => [styles.galleryButton, pressed && styles.pressed]}
        >
          <Ionicons name="images-outline" size={18} color="#2F5A1F" />
          <Text style={styles.galleryLabel}>{value?.uri && !value.presetKey ? "Choose another photo" : "Upload from gallery"}</Text>
        </Pressable>
        {value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove selected photo"
            disabled={disabled}
            onPress={() => onChange(null)}
            style={({ pressed }) => [styles.removeButton, pressed && styles.pressed]}
          >
            <Ionicons name="trash-outline" size={18} color="#B42318" />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>or pick an avatar</Text>
        <View style={styles.dividerLine} />
      </View>

      <View style={styles.presetGrid}>
        {presets.map((preset) => {
          const selected = value?.presetKey === preset.key;
          return (
            <Pressable
              key={preset.key}
              accessibilityRole="radio"
              accessibilityLabel={`Avatar ${preset.key.replace("preset", "")}`}
              accessibilityState={{ checked: selected }}
              disabled={disabled}
              onPress={() => onChange({ assetModule: preset.source, presetKey: preset.key, mimeType: "image/jpeg" })}
              style={({ pressed }) => [styles.preset, selected && styles.presetSelected, pressed && styles.pressed]}
            >
              <Image source={preset.source} style={styles.presetImage} contentFit="cover" />
              {selected ? (
                <View style={styles.presetCheck}>
                  <Ionicons name="checkmark" size={11} color="#FFFFFF" />
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {PRESET_PROFILE_IMAGES.length > COLLAPSED_PRESETS ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowAll((current) => !current)}
          style={({ pressed }) => [styles.moreButton, pressed && styles.pressed]}
        >
          <Text style={styles.moreLabel}>{showAll ? "Show fewer" : "Show more avatars"}</Text>
          <Ionicons name={showAll ? "chevron-up" : "chevron-down"} size={15} color="#365624" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center" },
  avatarRing: {
    width: 148, height: 148, borderRadius: 74, padding: 5,
    borderWidth: 2, borderStyle: "dashed", borderColor: "#B9CDB2", backgroundColor: "#F6F8F5",
  },
  avatarRingSelected: { borderStyle: "solid", borderColor: "#68AE45" },
  avatar: { width: "100%", height: "100%", borderRadius: 70 },
  cameraBadge: {
    position: "absolute", right: 4, bottom: 6, width: 38, height: 38, borderRadius: 19,
    backgroundColor: "#9AEA62", alignItems: "center", justifyContent: "center",
    borderWidth: 3, borderColor: "#FFFFFF",
  },
  actions: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18, alignSelf: "stretch" },
  galleryButton: {
    flex: 1, minHeight: 50, borderRadius: 14, borderWidth: 1, borderColor: "#CFE0C8",
    backgroundColor: "#EDF9E7", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
  },
  galleryLabel: { color: "#2F5A1F", fontFamily: fonts.semiBold, fontSize: 15 },
  removeButton: {
    width: 50, height: 50, borderRadius: 14, borderWidth: 1, borderColor: "#F3D2CF",
    backgroundColor: "#FEF3F2", alignItems: "center", justifyContent: "center",
  },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch", marginTop: 22, marginBottom: 14 },
  dividerLine: { flex: 1, height: 1, backgroundColor: "#E6ECE3" },
  dividerText: { color: "#6B7280", fontFamily: fonts.medium, fontSize: 13 },
  presetGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 12 },
  preset: {
    width: 56, height: 56, borderRadius: 28, padding: 2,
    borderWidth: 2, borderColor: "transparent",
  },
  presetSelected: { borderColor: "#467C32" },
  presetImage: { width: "100%", height: "100%", borderRadius: 26 },
  presetCheck: {
    position: "absolute", right: -2, bottom: -2, width: 20, height: 20, borderRadius: 10,
    backgroundColor: "#467C32", borderWidth: 2, borderColor: "#FFFFFF",
    alignItems: "center", justifyContent: "center",
  },
  moreButton: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 12, marginTop: 6 },
  moreLabel: { color: "#365624", fontFamily: fonts.semiBold, fontSize: 14 },
  pressed: { opacity: 0.75 },
});
