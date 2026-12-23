import { Image, ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SPORT_NAMES, canonicalSport, sportDisplayName, sportIconSource } from "./opponentUi";

/** Horizontal sport chips; the selected sport is listed first so it's visible without scrolling. */
export default function SportChipPicker({ value, onChange, textColor, borderColor, activeBg, activeText, inputBg }) {
  const selected = canonicalSport(value);
  const names = selected && SPORT_NAMES.includes(selected)
    ? [selected, ...SPORT_NAMES.filter((n) => n !== selected)]
    : selected
      ? [selected, ...SPORT_NAMES]
      : SPORT_NAMES;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
      {names.map((name) => {
        const active = name === selected;
        const icon = sportIconSource(name);
        return (
          <TouchableOpacity
            key={name}
            onPress={() => onChange(name)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              borderWidth: 1,
              borderColor: active ? activeBg : borderColor,
              backgroundColor: active ? activeBg : inputBg || "transparent",
            }}
          >
            {icon ? (
              <View style={{ width: 18, height: 18, alignItems: "center", justifyContent: "center" }}>
                <Image source={icon} style={{ width: 18, height: 18 }} resizeMode="contain" />
              </View>
            ) : null}
            <Text style={{ fontSize: 13, fontWeight: "700", color: active ? activeText : textColor }}>{sportDisplayName(name)}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}
