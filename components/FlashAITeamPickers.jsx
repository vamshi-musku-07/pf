import { useState } from "react";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import GooglePlacesInput from "@/components/GooglePlacesInput";
import AttachBookedCourt, { homeCourtLocation } from "@/components/teams/AttachBookedCourt";
import { fonts } from "@/constants/typography";

const INK = "#111111";
const MUTED = "#6B6B6B";
const LINE = "#E7E7E2";

const LIGHT_THEME = {
  surface: "#FAFAF8",
  card: "#FFFFFF",
  border: LINE,
  text: INK,
  textDim: MUTED,
  accent: INK,
  bg: "#FAFAF8",
};

export const TEAM_LOGO_OPTIONS = [
  { name: "Boxer", image: require("@/assets/team-logos/boxer.webp"), path: "/team-logos/boxer.webp" },
  { name: "Lion", image: require("@/assets/team-logos/female-lion.webp"), path: "/team-logos/female-lion.webp" },
  { name: "Hyena", image: require("@/assets/team-logos/hyna.webp"), path: "/team-logos/hyna.webp" },
  { name: "BlueBee", image: require("@/assets/team-logos/ice-monster.webp"), path: "/team-logos/ice-monster.webp" },
  { name: "Tiger", image: require("@/assets/team-logos/ice-tiger.webp"), path: "/team-logos/ice-tiger.webp" },
  { name: "MrDog", image: require("@/assets/team-logos/white-dog.webp"), path: "/team-logos/white-dog.webp" },
  { name: "Puppy", image: require("@/assets/team-logos/yellow-dog.webp"), path: "/team-logos/yellow-dog.webp" },
  { name: "Player", image: require("@/assets/team-logos/wolf1.webp"), path: "/team-logos/wolf1.webp" },
  { name: "Mascot", image: require("@/assets/team-logos/mascot-skunk.webp"), path: "/team-logos/mascot-skunk.webp" },
];

export function FlashAILocationPickerCard({ sport, onConfirm }) {
  const [location, setLocation] = useState("");
  const [homeCourt, setHomeCourt] = useState(null);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <View style={styles.doneRow}>
        <Ionicons name="checkmark-circle" size={14} color="#16A34A" />
        <Text style={styles.doneText} numberOfLines={1}>
          {homeCourt ? `Tied court: ${homeCourt.venueName}` : `Location: ${location}`}
        </Text>
      </View>
    );
  }

  const confirm = () => {
    const loc = String(location || "").trim();
    if (!loc) return;
    setDone(true);
    onConfirm?.({ location: loc, homeCourt });
  };

  return (
    <View style={styles.card}>
      <Text style={styles.heading}>Team location or booked court</Text>
      <GooglePlacesInput
        value={location}
        onSelect={(next) => {
          setLocation(next);
          if (homeCourt && next !== homeCourtLocation(homeCourt)) setHomeCourt(null);
        }}
        placeholder="Type city, area or venue…"
        inputStyle={{ backgroundColor: "#FAFAF8", borderWidth: 1, borderColor: LINE }}
      />
      <AttachBookedCourt
        T={LIGHT_THEME}
        isDark={false}
        sport={sport || ""}
        value={homeCourt}
        onChange={(court) => {
          setHomeCourt(court);
          if (court) setLocation(homeCourtLocation(court));
        }}
      />
      <TouchableOpacity
        onPress={confirm}
        disabled={!location.trim()}
        style={[styles.primaryBtn, !location.trim() && { opacity: 0.4 }]}
        accessibilityRole="button"
      >
        <Text style={styles.primaryBtnText}>
          {homeCourt ? `Tie ${homeCourt.venueName}` : "Use this location"}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

export function FlashAILogoPickerCard({ onSelect }) {
  const [picked, setPicked] = useState(null);

  if (picked) {
    return (
      <View style={styles.doneRow}>
        <Ionicons name="checkmark-circle" size={14} color="#16A34A" />
        {picked.previewUri ? <Image source={{ uri: picked.previewUri }} style={styles.doneThumb} contentFit="cover" /> : null}
        <Text style={styles.doneText}>
          {picked.path ? `Selected logo: ${picked.name}` : "Skipped logo"}
        </Text>
      </View>
    );
  }

  const choose = (logo) => {
    setPicked(logo);
    onSelect?.(logo);
  };

  const pickFromDevice = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Photo permission needed", "Allow photo library access to pick a team logo from your device.");
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.7,
      });
      if (res.canceled || !res.assets?.[0]?.uri) return;
      const uri = res.assets[0].uri;
      choose({ name: "Device photo", path: uri, previewUri: uri, isLocal: true });
    } catch {
      Alert.alert("Could not open photos", "Please try again or choose one of the logos below.");
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.logoHeader}>
        <Text style={styles.heading}>Pick a team logo</Text>
        <TouchableOpacity onPress={() => choose({ name: "None", path: null })} accessibilityRole="button">
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.logoRow} style={{ flexGrow: 0 }}>
        <TouchableOpacity
          onPress={pickFromDevice}
          activeOpacity={0.8}
          style={styles.logoItem}
          accessibilityRole="button"
          accessibilityLabel="Select logo from device"
        >
          <View style={styles.deviceBtn}>
            <Ionicons name="images-outline" size={22} color={INK} />
          </View>
          <Text style={styles.logoName} numberOfLines={1}>Device</Text>
        </TouchableOpacity>
        {TEAM_LOGO_OPTIONS.map((logo) => (
          <TouchableOpacity
            key={logo.path}
            onPress={() => choose(logo)}
            activeOpacity={0.8}
            style={styles.logoItem}
            accessibilityRole="button"
            accessibilityLabel={`Select ${logo.name} logo`}
          >
            <Image source={logo.image} style={styles.logoImg} contentFit="cover" />
            <Text style={styles.logoName} numberOfLines={1}>{logo.name}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: LINE,
    gap: 10,
  },
  heading: { color: INK, fontSize: 13, fontFamily: fonts.bold },
  primaryBtn: {
    backgroundColor: INK,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontFamily: fonts.bold },
  logoHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  skipText: { color: MUTED, fontSize: 12, fontFamily: fonts.medium },
  logoRow: { gap: 10, paddingVertical: 2 },
  logoItem: { alignItems: "center", width: 62, gap: 4 },
  logoImg: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#F2F2EE", borderWidth: 1, borderColor: LINE },
  deviceBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#F2F2EE",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: MUTED,
    alignItems: "center",
    justifyContent: "center",
  },
  doneThumb: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: LINE },
  logoName: { color: INK, fontSize: 11, fontFamily: fonts.medium },
  doneRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 },
  doneText: { color: MUTED, fontSize: 12, fontFamily: fonts.medium },
});
