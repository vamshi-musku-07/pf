import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { fetchCourtBookingCards } from "@/hooks/useHomeUpcomingGames";
import { fonts } from "@/constants/typography";

const ACCENT = "#00B665";

/** Team venue text for an attached court: "Venue, Area, City". */
export function homeCourtLocation(court) {
  if (!court) return "";
  return [court.venueName, court.area, court.city].filter(Boolean).join(", ");
}

export function homeCourtFromCard(card) {
  const b = card?.booking || {};
  return {
    bookingId: String(card?.bookingId || ""),
    venueName: String(card?.title || "").trim(),
    courtName: String(card?.courtName || "").trim(),
    sport: String(card?.sport || "").trim(),
    area: String(b.area || "").trim(),
    city: String(b.city || "").trim(),
    cover: card?.cover || "",
  };
}

function SkeletonRow({ T }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        padding: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: T.border,
        backgroundColor: T.surface,
        marginBottom: 10,
        opacity: 0.6,
      }}
    >
      <View style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: T.border }} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <View style={{ width: "60%", height: 12, borderRadius: 6, backgroundColor: T.border }} />
        <View style={{ width: "40%", height: 10, borderRadius: 5, backgroundColor: T.border, marginTop: 8 }} />
        <View style={{ width: "50%", height: 10, borderRadius: 5, backgroundColor: T.border, marginTop: 6 }} />
      </View>
    </View>
  );
}

/**
 * Lets the owner attach one of their upcoming court bookings as the team's
 * venue. Tapping a card attaches it; tapping the attached card detaches it.
 */
export default function AttachBookedCourt({ T, isDark, value, onChange, sport }) {
  const router = useRouter();
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      setCards(await fetchCourtBookingCards());
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const selectedId = value?.bookingId || "";
  const sportKey = String(sport || "").replace(/\s+/g, "").toLowerCase();
  const sorted = [...cards].sort((a, b) => {
    const am = String(a.sport || "").replace(/\s+/g, "").toLowerCase() === sportKey ? 0 : 1;
    const bm = String(b.sport || "").replace(/\s+/g, "").toLowerCase() === sportKey ? 0 : 1;
    return am - bm;
  });
  const attachedMissing = selectedId && !cards.some((c) => String(c.bookingId) === selectedId);

  const toggle = (card) => {
    Haptics.selectionAsync().catch(() => {});
    if (String(card.bookingId) === selectedId) onChange(null);
    else onChange(homeCourtFromCard(card));
  };

  const selectedBg = isDark ? "rgba(0,182,101,0.12)" : "#ECFDF5";

  const renderCard = (card, { attached }) => (
    <Pressable
      key={card.bookingId}
      onPress={() => toggle(card)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        padding: 12,
        borderRadius: 16,
        borderWidth: 2,
        borderColor: attached ? ACCENT : T.border,
        backgroundColor: attached ? selectedBg : T.surface,
        marginBottom: 10,
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
      accessibilityRole="button"
      accessibilityState={{ selected: attached }}
      accessibilityLabel={`${attached ? "Detach" : "Attach"} ${card.title} ${card.courtName}`}
    >
      <View style={{ width: 56, height: 56, borderRadius: 12, overflow: "hidden", backgroundColor: isDark ? "#2C2C2E" : "#F3F4F6", alignItems: "center", justifyContent: "center" }}>
        {card.cover ? (
          <ExpoImage source={{ uri: card.cover }} style={{ width: 56, height: 56 }} contentFit="cover" cachePolicy="memory-disk" />
        ) : (
          <Ionicons name="tennisball-outline" size={24} color={T.textDim} />
        )}
      </View>

      <View style={{ flex: 1, minWidth: 0, marginLeft: 12 }}>
        <Text numberOfLines={1} style={{ color: T.text, fontFamily: fonts.oswaldBold, fontSize: 15 }}>
          {card.title}
        </Text>
        <Text numberOfLines={1} style={{ color: T.textDim, fontFamily: fonts.semiBold, fontSize: 12, marginTop: 2 }}>
          {[card.courtName, card.sport].filter(Boolean).join(" • ")}
        </Text>
        {card.dateLabel || card.timeLabel ? (
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 4 }}>
            <Ionicons name="calendar-outline" size={12} color={T.textDim} />
            <Text numberOfLines={1} style={{ color: T.textDim, fontFamily: fonts.regular, fontSize: 12, marginLeft: 4, flexShrink: 1 }}>
              {[card.dateLabel, card.timeLabel].filter(Boolean).join(" · ")}
            </Text>
          </View>
        ) : null}
        {card.place ? (
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 2 }}>
            <Ionicons name="location-outline" size={12} color={T.textDim} />
            <Text numberOfLines={1} style={{ color: T.textDim, fontFamily: fonts.regular, fontSize: 12, marginLeft: 4, flexShrink: 1 }}>
              {card.place}
            </Text>
          </View>
        ) : null}
      </View>

      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: 13,
          marginLeft: 10,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: attached ? ACCENT : "transparent",
          borderWidth: attached ? 0 : 2,
          borderColor: T.border,
        }}
      >
        {attached ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
      </View>
    </Pressable>
  );

  return (
    <View style={{ marginTop: 22 }}>
      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: T.border }} />
        <Text style={{ color: T.textDim, fontFamily: fonts.semiBold, fontSize: 12, marginHorizontal: 10 }}>OR</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: T.border }} />
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 4 }}>
        <Ionicons name="link-outline" size={18} color={ACCENT} />
        <Text style={{ color: T.text, fontFamily: fonts.oswaldBold, fontSize: 17, marginLeft: 6, flex: 1 }}>
          Attach your booked court
        </Text>
        {!loading ? (
          <TouchableOpacity onPress={load} hitSlop={10} accessibilityLabel="Refresh booked courts">
            <Ionicons name="refresh" size={18} color={T.textDim} />
          </TouchableOpacity>
        ) : (
          <ActivityIndicator size="small" color={T.textDim} />
        )}
      </View>
      <Text style={{ color: T.textDim, fontFamily: fonts.regular, fontSize: 13, marginBottom: 14 }}>
        Pick one of your upcoming bookings to use as your team&apos;s venue.
      </Text>

      {attachedMissing ? renderCard(
        {
          bookingId: value.bookingId,
          title: value.venueName || "Attached court",
          courtName: value.courtName,
          sport: value.sport,
          cover: value.cover,
          place: [value.area, value.city].filter(Boolean).join(", "),
        },
        { attached: true },
      ) : null}

      {loading && cards.length === 0 ? (
        <>
          <SkeletonRow T={T} />
          <SkeletonRow T={T} />
        </>
      ) : failed && cards.length === 0 ? (
        <View style={{ alignItems: "center", padding: 18, borderRadius: 16, borderWidth: 1, borderColor: T.border, backgroundColor: T.surface }}>
          <Ionicons name="cloud-offline-outline" size={24} color={T.textDim} />
          <Text style={{ color: T.text, fontFamily: fonts.semiBold, fontSize: 14, marginTop: 8 }}>
            Couldn&apos;t load your bookings
          </Text>
          <TouchableOpacity onPress={load} style={{ marginTop: 10 }}>
            <Text style={{ color: ACCENT, fontFamily: fonts.bold, fontSize: 13 }}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : sorted.length === 0 && !attachedMissing ? (
        <View style={{ alignItems: "center", padding: 18, borderRadius: 16, borderWidth: 1, borderStyle: "dashed", borderColor: T.border, backgroundColor: T.surface }}>
          <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: isDark ? "#1F2A24" : "#F0FDF4" }}>
            <Ionicons name="calendar-outline" size={22} color={ACCENT} />
          </View>
          <Text style={{ color: T.text, fontFamily: fonts.semiBold, fontSize: 14, marginTop: 10 }}>
            No upcoming court bookings
          </Text>
          <Text style={{ color: T.textDim, fontFamily: fonts.regular, fontSize: 12, marginTop: 4, textAlign: "center" }}>
            Book a court and it will show up here to attach.
          </Text>
          <TouchableOpacity
            onPress={() => router.push("/courts")}
            activeOpacity={0.85}
            style={{ marginTop: 12, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, backgroundColor: ACCENT }}
          >
            <Text style={{ color: "#FFFFFF", fontFamily: fonts.bold, fontSize: 13 }}>Book a court</Text>
          </TouchableOpacity>
        </View>
      ) : (
        sorted.map((card) => renderCard(card, { attached: String(card.bookingId) === selectedId }))
      )}
    </View>
  );
}
