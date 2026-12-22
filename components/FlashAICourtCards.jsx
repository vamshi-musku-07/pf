import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { fonts } from "@/constants/typography";

const INK = "#111111";
const MUTED = "#6B6B6B";
const LINE = "#E7E7E2";

const distanceLabel = (km) => {
  if (km == null) return null;
  return km < 1 ? `${Math.round(km * 1000)} m away` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km away`;
};

export default function FlashAICourtCards({ courts, onOpen }) {
  if (!courts?.length) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.scroll}
    >
      {courts.map((c) => {
        const away = distanceLabel(c.distanceKm);
        const place = [c.area, c.city && c.city !== c.area ? c.city : null].filter(Boolean).join(", ");
        return (
          <TouchableOpacity
            key={String(c.id)}
            activeOpacity={0.85}
            onPress={() => onOpen?.(c)}
            style={styles.card}
            accessibilityRole="button"
            accessibilityLabel={`Open ${c.name}`}
          >
            <Image source={c.image} style={styles.image} contentFit="cover" transition={150} />
            <View style={styles.body}>
              <Text style={styles.name} numberOfLines={1}>{c.name}</Text>
              {place ? <Text style={styles.meta} numberOfLines={1}>{place}</Text> : null}
              <View style={styles.footer}>
                {away ? (
                  <View style={styles.pill}>
                    <Ionicons name="navigate" size={10} color={INK} />
                    <Text style={styles.pillText}>{away}</Text>
                  </View>
                ) : null}
                {c.pricePerHour ? <Text style={styles.price}>₹{c.pricePerHour}/hr</Text> : null}
              </View>
              {c.sports?.length ? (
                <Text style={styles.sports} numberOfLines={1}>{c.sports.slice(0, 3).join(" · ")}</Text>
              ) : null}
            </View>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { marginTop: 8, marginHorizontal: -24, flexGrow: 0 },
  row: { paddingHorizontal: 24, gap: 10, alignItems: "flex-start" },
  card: {
    width: 176,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: LINE,
    overflow: "hidden",
  },
  image: { width: "100%", height: 76, backgroundColor: "#EEE" },
  body: { padding: 9, gap: 2 },
  name: { color: INK, fontSize: 13, fontFamily: fonts.bold },
  meta: { color: MUTED, fontSize: 11, fontFamily: fonts.regular },
  footer: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 3 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#F2F2EE",
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  pillText: { color: INK, fontSize: 10, fontFamily: fonts.medium },
  price: { color: INK, fontSize: 11, fontFamily: fonts.bold },
  sports: { color: MUTED, fontSize: 10, fontFamily: fonts.regular, marginTop: 1 },
});
