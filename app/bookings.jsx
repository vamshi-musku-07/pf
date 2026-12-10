import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Dimensions,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { fonts } from "@/constants/typography";
import { getAccessToken } from "@/lib/tokenStorage";
import { goBackTo, getBackToParam, BACK_TO_PROFILE } from "@/lib/navigationBack";
import { fetchMyPlayBookings } from "@/components/courts/courtsApi";
import CourtsTicketCard, {
  CourtsTicketCardSkeleton,
} from "@/components/courts/CourtsTicketCard";
import PlayTicketScreen from "@/components/courts/PlayTicketScreen";
import Text from "@/components/courts/PlayText";
import {
  isPastPlayCard,
  mapPlayBooking,
  sortTickets,
} from "@/components/courts/mapPlayBooking";
import { CourtsAuthProvider } from "@/components/courts/useCourtsAuth";

const BOOKINGS_EMPTY_ICON = require("../assets/images/bookings-empty-3d.png");

const { width: SCREEN_W } = Dimensions.get("window");
const CARD_W = Math.min(SCREEN_W - 32, 360);
const CARD_H = 132;

function BookingsScreenBody() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const backTo = getBackToParam(params);
  const insets = useSafeAreaInsets();
  const { isDark } = useAppearance();
  const T = getAppTheme(isDark);
  const { isSignedIn, isLoaded } = useBackendAuth();

  const [tab, setTab] = useState("upcoming");
  const [loading, setLoading] = useState(true);
  const [bookings, setBookings] = useState([]);
  const [error, setError] = useState("");
  const [openTicket, setOpenTicket] = useState(null);

  const load = useCallback(async () => {
    if (!isSignedIn) {
      setBookings([]);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const token = await getAccessToken();
      if (!token) {
        setBookings([]);
        return;
      }
      const data = await fetchMyPlayBookings(token);
      setBookings(Array.isArray(data?.bookings) ? data.bookings : []);
    } catch (err) {
      setError(err?.message || "Could not load bookings");
      setBookings([]);
    } finally {
      setLoading(false);
    }
  }, [isSignedIn]);

  useEffect(() => {
    if (!isLoaded) return;
    load();
  }, [isLoaded, load]);

  const cards = useMemo(() => {
    const mapped = bookings.map(mapPlayBooking);
    const filtered = mapped.filter((card) =>
      tab === "past" ? isPastPlayCard(card) : !isPastPlayCard(card)
    );
    return sortTickets(filtered, tab === "past");
  }, [bookings, tab]);

  const colors = {
    text: T.text,
    textMuted: T.textMuted,
    textSecondary: T.textMuted,
  };

  return (
    <View style={[styles.root, { backgroundColor: isDark ? T.bg : "#F3F4F6" }]}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} />
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <Pressable
          onPress={() => goBackTo(router, backTo, BACK_TO_PROFILE)}
          hitSlop={10}
          style={styles.backBtn}
        >
          <Ionicons name="chevron-back" size={26} color={T.text} />
        </Pressable>
        <Text style={[styles.title, { color: T.text }]} numberOfLines={1}>
          My bookings
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.tabsWrap}>
        <View
          style={[
            styles.track,
            { backgroundColor: isDark ? T.surfaceAlt || T.surface : "#E5E7EB" },
          ]}
        >
          {[
            { id: "upcoming", label: "Upcoming" },
            { id: "past", label: "Past" },
          ].map((option) => {
            const selected = tab === option.id;
            return (
              <Pressable
                key={option.id}
                onPress={() => setTab(option.id)}
                style={[
                  styles.chip,
                  selected && {
                    backgroundColor: isDark ? T.surface : "#FFFFFF",
                    borderColor: isDark ? T.border : "#D1D5DB",
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipLabel,
                    { color: selected ? T.text : T.textMuted },
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {!isLoaded || loading ? (
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {[0, 1, 2].map((key) => (
            <CourtsTicketCardSkeleton
              key={key}
              width={CARD_W}
              height={CARD_H}
              dividerX={CARD_W * 0.48}
              isDark={isDark}
            />
          ))}
        </ScrollView>
      ) : !isSignedIn ? (
        <View style={styles.empty}>
          <Ionicons name="log-in-outline" size={36} color={T.textMuted} />
          <Text style={[styles.emptyTitle, { color: T.text }]}>Sign in to see bookings</Text>
          <Text style={[styles.emptyHint, { color: T.textMuted }]}>
            Court tickets from PlayFlash show up here after you book.
          </Text>
        </View>
      ) : error ? (
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: T.text }]}>Could not load</Text>
          <Text style={[styles.emptyHint, { color: T.textMuted }]}>{error}</Text>
          <Pressable onPress={load} style={[styles.retry, { backgroundColor: T.text }]}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : cards.length === 0 ? (
        <View style={styles.empty}>
          <ExpoImage
            source={BOOKINGS_EMPTY_ICON}
            style={styles.emptyImage}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={0}
          />
          <Text style={[styles.emptyTitle, { color: T.text }]}>
            {tab === "upcoming" ? "No upcoming bookings" : "No past bookings"}
          </Text>
          <Text style={[styles.emptyHint, { color: T.textMuted }]}>
            {tab === "upcoming"
              ? "Upcoming PlayFlash court tickets will show up here."
              : "Finished tickets will show up here."}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
          {cards.map((card) => (
            <CourtsTicketCard
              key={card.id}
              ticket={card}
              width={CARD_W}
              height={CARD_H}
              dividerX={CARD_W * 0.48}
              isDark={isDark}
              colors={colors}
              onPress={() => setOpenTicket(card.playBooking)}
            />
          ))}
        </ScrollView>
      )}

      {openTicket ? (
        <PlayTicketScreen
          bookings={[openTicket]}
          onClose={() => {
            setOpenTicket(null);
            load();
          }}
        />
      ) : null}
    </View>
  );
}

export default function BookingsScreen() {
  return (
    <CourtsAuthProvider>
      <BookingsScreenBody />
    </CourtsAuthProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    // minHeight (not height): paddingTop already includes the status bar inset,
    // a fixed height squeezed the row and pushed the arrow into the toggle
    minHeight: 56,
    paddingHorizontal: 8,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  backBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: {
    flex: 1,
    textAlign: "center",
    fontSize: 20,
    fontFamily: fonts.oswaldBold,
    letterSpacing: 0.3,
  },
  headerSpacer: { width: 44 },
  tabsWrap: { paddingHorizontal: 16, paddingBottom: 12 },
  track: {
    flexDirection: "row",
    borderRadius: 999,
    padding: 4,
    gap: 4,
  },
  chip: {
    flex: 1,
    height: 36,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
  },
  chipLabel: { fontSize: 14, fontWeight: "600" },
  list: { paddingHorizontal: 16, paddingBottom: 40, gap: 14 },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    gap: 8,
  },
  emptyImage: { width: 180, height: 150, marginBottom: 4 },
  emptyTitle: {
    fontSize: 20,
    fontFamily: fonts.oswaldBold,
    letterSpacing: 0.3,
    textAlign: "center",
    marginTop: 8,
  },
  emptyHint: { fontSize: 14, lineHeight: 20, textAlign: "center" },
  retry: {
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryText: { color: "#FFFFFF", fontWeight: "700" },
});
