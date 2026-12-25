import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { EXTRA_SPORT_OPTIONS, SPORT_OPTIONS } from "@/constants/onboarding";
import { fonts } from "@/constants/typography";

const PANEL_COLORS = ["#F5F6F3", "#E8EDE5"];
const SELECTED_PANEL_COLORS = ["#F3FDEA", "#DAF3CD"];

function SportGrid({ options, selectedSports, onToggleSport, disabled }) {
  return (
    <View style={styles.grid}>
      {options.map(({ key, label, image }) => {
        const checked = selectedSports?.includes(key) ?? false;
        return (
          <Pressable
            key={key}
            accessibilityRole="checkbox"
            accessibilityLabel={label}
            aria-checked={checked}
            disabled={disabled}
            onPress={() => onToggleSport(key)}
            style={({ pressed }) => [
              styles.card, checked && styles.cardSelected, pressed && styles.pressed,
            ]}
          >
            <LinearGradient
              colors={checked ? SELECTED_PANEL_COLORS : PANEL_COLORS}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.artwork}
            >
              <Image accessible={false} source={image} resizeMode="contain" style={styles.image} />
            </LinearGradient>
            <View style={[styles.check, checked && styles.checkSelected]}>
              {checked && <Ionicons name="checkmark" size={15} color="#FFFFFF" />}
            </View>
            <Text style={styles.label}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function SportsPicker({
  selectedSports, onToggleSport, expanded, onToggleExpanded, disabled,
}) {
  return (
    <View style={styles.picker}>
      <SportGrid
        options={SPORT_OPTIONS}
        selectedSports={selectedSports}
        onToggleSport={onToggleSport}
        disabled={disabled}
      />
      <Pressable
        accessibilityRole="button"
        aria-expanded={expanded}
        disabled={disabled}
        onPress={onToggleExpanded}
        style={({ pressed }) => [styles.more, pressed && styles.pressed]}
      >
        <Text style={styles.moreLabel}>{expanded ? "Show fewer sports" : "Show more sports"}</Text>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={16} color="#365624" />
      </Pressable>
      {expanded && (
        <SportGrid
          options={EXTRA_SPORT_OPTIONS}
          selectedSports={selectedSports}
          onToggleSport={onToggleSport}
          disabled={disabled}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  picker: { gap: 12 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12,
  },
  card: {
    width: "48.5%",
    minHeight: 96,
    padding: 4,
    borderWidth: 1.5,
    borderColor: "#E4E7E2",
    borderRadius: 20,
    backgroundColor: "#FFFFFF",
  },
  cardSelected: { borderColor: "#4E8731", backgroundColor: "#F7FCF4" },
  artwork: {
    aspectRatio: 1.65,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 15,
  },
  image: { width: "72%", height: "96%", maxHeight: 132 },
  label: {
    paddingHorizontal: 5,
    paddingVertical: 8,
    textAlign: "center",
    fontFamily: fonts.oswaldSemiBold,
    fontSize: 16,
    lineHeight: 23,
    color: "#081126",
  },
  check: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#A3AFA0",
    backgroundColor: "#FFFFFF",
  },
  checkSelected: { backgroundColor: "#365F29", borderColor: "#365F29" },
  more: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: "#F3F6F0",
  },
  moreLabel: { color: "#365624", fontFamily: fonts.semiBold, fontSize: 14 },
  pressed: { opacity: 0.75 },
});
