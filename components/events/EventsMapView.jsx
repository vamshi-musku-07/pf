import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Image,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/constants/typography";
import { LUMA, formatLumaTime } from "@/components/events/EventsHome";
import { resolveEventMapPoints } from "@/lib/geocodeEventLocation";

const FONT = {
  heading: fonts.oswaldSemiBold,
  headingMedium: fonts.oswaldMedium,
  side: fonts.semiBold,
  sideBold: fonts.bold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
};

const SCREEN_W = Dimensions.get("window").width;
const CARD_W = Math.round(SCREEN_W * 0.82);
const CARD_GAP = 12;
const H_PAD = 16;
const ORANGE = "#F97316";
const AVATAR_COLORS = ["#7C5CFF", "#0369A1", "#B45309", "#065F46", "#BE185D"];

const TIME_FILTERS = [
  { key: "upcoming", label: "Upcoming" },
  { key: "today", label: "Today" },
  { key: "tomorrow", label: "Tomorrow" },
  { key: "weekend", label: "Weekend" },
];

const getParticipantCount = (ev) =>
  Number(ev?.participantCount ?? (Array.isArray(ev?.participants) ? ev.participants.length : 0)) || 0;

const getHostName = (ev) => {
  const createdBy = ev?.createdBy;
  if (!createdBy) return "Host";
  if (typeof createdBy === "object") {
    return createdBy.username || createdBy.name || createdBy.fullname || createdBy.email || "Host";
  }
  return "Host";
};

function markerSize(count) {
  if (count >= 100) return 54;
  if (count >= 20) return 46;
  return 40;
}

function EventPin({ count }) {
  const size = markerSize(count);
  return (
    <View style={{ alignItems: "center" }}>
      <View style={styles.attendeeBadge}>
        <Ionicons name="people" size={11} color="#fff" />
        <Text style={styles.attendeeBadgeText}>{count}</Text>
      </View>
      <View
        style={[
          styles.pinBody,
          {
            width: size,
            height: size,
            borderRadius: size * 0.28,
          },
        ]}
      />
      <View style={styles.pinStem} />
      <View style={styles.pinTip} />
    </View>
  );
}

function MapEventCard({
  ev,
  userProfiles,
  saved,
  onOpen,
  onShare,
  onToggleSave,
  width,
}) {
  const thumb = ev?.photos?.[0]?.url || ev?.recap?.coverPhotoUrl || null;
  const count = getParticipantCount(ev);
  const host = getHostName(ev);
  const shown = (ev?.participants || []).slice(0, 3);

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={() => onOpen?.(ev)}
      style={[styles.card, { width }]}
    >
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={styles.cardTitle}>
            {ev.title}
          </Text>
          <Text numberOfLines={1} style={styles.cardMeta}>
            {formatLumaTime(ev.date, ev.time)}
          </Text>
          <Text numberOfLines={1} style={styles.cardMeta}>
            by {host}
          </Text>
        </View>
        {thumb ? (
          <Image source={{ uri: thumb }} style={styles.cardThumb} />
        ) : (
          <View style={[styles.cardThumb, styles.cardThumbFallback]}>
            <Ionicons name="calendar" size={20} color={LUMA.textFaint} />
          </View>
        )}
      </View>

      <View style={styles.cardFooter}>
        <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
          <View style={{ flexDirection: "row" }}>
            {shown.map((p, i) => {
              const profile = userProfiles?.[p.userId];
              const uri = profile?.profilePicture;
              const initials = String(p.name || profile?.username || "?").slice(0, 1).toUpperCase();
              const style = {
                width: 22,
                height: 22,
                borderRadius: 11,
                borderWidth: 1.5,
                borderColor: "#2A2A2E",
                marginLeft: i === 0 ? 0 : -7,
                backgroundColor: AVATAR_COLORS[i % AVATAR_COLORS.length],
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
              };
              if (uri) return <Image key={p.userId || i} source={{ uri }} style={style} />;
              return (
                <View key={p.userId || i} style={style}>
                  <Text style={{ color: "#fff", fontSize: 9, fontWeight: "700" }}>{initials}</Text>
                </View>
              );
            })}
          </View>
          <Text style={styles.cardAttendees}>
            {count} attendee{count === 1 ? "" : "s"}
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 14 }}>
          <TouchableOpacity onPress={() => onShare?.(ev)} hitSlop={8}>
            <Ionicons name="arrow-redo-outline" size={18} color={LUMA.textDim} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onToggleSave?.(ev)} hitSlop={8}>
            <Ionicons
              name={saved ? "heart" : "heart-outline"}
              size={18}
              color={saved ? LUMA.heart : LUMA.textDim}
            />
          </TouchableOpacity>
        </View>
      </View>
    </TouchableOpacity>
  );
}

export default function EventsMapView({
  visible,
  events = [],
  userProfiles = {},
  savedEventIds = {},
  userLocation = null,
  timeFilter = "upcoming",
  onTimeFilterChange,
  searchInput = "",
  onOpenSearch,
  onOpenFilters,
  onClose,
  onOpenEvent,
  onShareEvent,
  onToggleSave,
  onSearchArea,
}) {
  const insets = useSafeAreaInsets();
  const mapRef = useRef(null);
  const listRef = useRef(null);
  const [points, setPoints] = useState([]);
  const [loadingPts, setLoadingPts] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [regionDirty, setRegionDirty] = useState(false);
  const [region, setRegion] = useState(null);

  const initialRegion = useMemo(() => {
    if (userLocation?.latitude && userLocation?.longitude) {
      return {
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
        latitudeDelta: 0.08,
        longitudeDelta: 0.08,
      };
    }
    // Hyderabad-ish fallback matching the reference screenshot area
    return {
      latitude: 17.4485,
      longitude: 78.3908,
      latitudeDelta: 0.08,
      longitudeDelta: 0.08,
    };
  }, [userLocation]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setLoadingPts(true);
    (async () => {
      const resolved = await resolveEventMapPoints(events);
      if (cancelled) return;
      setPoints(resolved);
      setLoadingPts(false);
      if (resolved.length) {
        setSelectedId(resolved[0]._id || resolved[0].id);
        const coords = resolved.map((e) => e.__map);
        setTimeout(() => {
          mapRef.current?.fitToCoordinates?.(coords, {
            edgePadding: { top: 80, right: 48, bottom: 220, left: 48 },
            animated: true,
          });
        }, 350);
      } else {
        setSelectedId(null);
        mapRef.current?.animateToRegion?.(initialRegion, 250);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, events, initialRegion]);

  const selectedIndex = useMemo(() => {
    if (!selectedId) return 0;
    const idx = points.findIndex((p) => (p._id || p.id) === selectedId);
    return idx >= 0 ? idx : 0;
  }, [points, selectedId]);

  const goToIndex = useCallback(
    (index) => {
      if (!points.length) return;
      const i = Math.max(0, Math.min(points.length - 1, index));
      const ev = points[i];
      const id = ev._id || ev.id;
      setSelectedId(id);
      try {
        listRef.current?.scrollToIndex?.({ index: i, animated: true });
      } catch {
        // list may not be measured yet
      }
      if (ev.__map) {
        mapRef.current?.animateToRegion?.(
          {
            ...ev.__map,
            latitudeDelta: 0.04,
            longitudeDelta: 0.04,
          },
          280,
        );
      }
    },
    [points],
  );

  const recenter = useCallback(() => {
    if (userLocation?.latitude && userLocation?.longitude) {
      mapRef.current?.animateToRegion?.(
        {
          latitude: userLocation.latitude,
          longitude: userLocation.longitude,
          latitudeDelta: 0.06,
          longitudeDelta: 0.06,
        },
        280,
      );
    } else {
      mapRef.current?.animateToRegion?.(initialRegion, 280);
    }
    setRegionDirty(false);
  }, [userLocation, initialRegion]);

  return (
    <Modal
      visible={!!visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={{ flex: 1, backgroundColor: LUMA.bg }}>
      <View style={[styles.topChrome, { paddingTop: Math.max(insets.top, 8) }]}>
        <View style={styles.searchRow}>
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={onOpenSearch}
            style={styles.searchBar}
          >
            <Ionicons name="search" size={18} color={LUMA.textDim} />
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: searchInput ? LUMA.text : LUMA.textDim,
                fontSize: 14,
                fontFamily: FONT.body,
              }}
            >
              {searchInput || "Search events or groups..."}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onOpenFilters} style={styles.filterBtn} hitSlop={6}>
            <Ionicons name="options-outline" size={22} color={LUMA.text} />
          </TouchableOpacity>
        </View>

        <ScrollTimeChips value={timeFilter} onChange={onTimeFilterChange} />
      </View>

      <View style={styles.mapShell}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
          initialRegion={initialRegion}
          showsUserLocation
          showsMyLocationButton={false}
          showsCompass={false}
          rotateEnabled={false}
          onRegionChangeComplete={(r) => {
            setRegion(r);
            setRegionDirty(true);
          }}
        >
          {points.map((ev) => {
            const id = ev._id || ev.id;
            const count = getParticipantCount(ev);
            const selected = id === selectedId;
            return (
              <Marker
                key={String(id)}
                coordinate={ev.__map}
                tracksViewChanges={Platform.OS === "android"}
                onPress={() => {
                  const idx = points.findIndex((p) => (p._id || p.id) === id);
                  goToIndex(idx);
                }}
                zIndex={selected ? 10 : 1}
                anchor={{ x: 0.5, y: 1 }}
              >
                <View style={{ opacity: selected ? 1 : 0.92, transform: [{ scale: selected ? 1.05 : 1 }] }}>
                  <EventPin count={count} />
                </View>
              </Marker>
            );
          })}
        </MapView>

        {regionDirty ? (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => {
              setRegionDirty(false);
              onSearchArea?.(region);
            }}
            style={styles.searchAreaBtn}
          >
            <Text style={styles.searchAreaText}>Search this area</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity activeOpacity={0.9} onPress={recenter} style={styles.gpsBtn}>
          <Ionicons name="navigate" size={18} color="#fff" />
        </TouchableOpacity>

        {loadingPts ? (
          <View style={styles.loadingBadge}>
            <ActivityIndicator color="#fff" size="small" />
          </View>
        ) : null}

        {points.length > 0 ? (
          <View style={[styles.carouselWrap, { paddingBottom: Math.max(insets.bottom, 10) + 56 }]}>
            <FlatList
              ref={listRef}
              data={points}
              keyExtractor={(item) => String(item._id || item.id)}
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={CARD_W + CARD_GAP}
              decelerationRate="fast"
              contentContainerStyle={{ paddingHorizontal: (SCREEN_W - CARD_W) / 2 }}
              ItemSeparatorComponent={() => <View style={{ width: CARD_GAP }} />}
              onMomentumScrollEnd={(e) => {
                const x = e.nativeEvent.contentOffset.x;
                const idx = Math.round(x / (CARD_W + CARD_GAP));
                goToIndex(idx);
              }}
              getItemLayout={(_, index) => ({
                length: CARD_W + CARD_GAP,
                offset: (CARD_W + CARD_GAP) * index,
                index,
              })}
              renderItem={({ item }) => (
                <MapEventCard
                  ev={item}
                  width={CARD_W}
                  userProfiles={userProfiles}
                  saved={!!savedEventIds[item._id]}
                  onOpen={onOpenEvent}
                  onShare={onShareEvent}
                  onToggleSave={onToggleSave}
                />
              )}
            />
          </View>
        ) : !loadingPts ? (
          <View style={[styles.emptyMapHint, { bottom: Math.max(insets.bottom, 10) + 70 }]}>
            <Text style={{ color: "#fff", fontFamily: FONT.side, fontSize: 13 }}>
              No mappable events in this filter
            </Text>
          </View>
        ) : null}

        <TouchableOpacity
          activeOpacity={0.9}
          onPress={onClose}
          style={[styles.backListBtn, { bottom: Math.max(insets.bottom, 12) }]}
        >
          <Ionicons name="list" size={16} color="#fff" />
          <Text style={styles.backListText}>Back to list</Text>
        </TouchableOpacity>
      </View>
      </View>
    </Modal>
  );
}

function ScrollTimeChips({ value, onChange }) {
  return (
    <View style={{ paddingBottom: 12 }}>
      <View style={{ flexDirection: "row", paddingHorizontal: H_PAD, gap: 8 }}>
        {TIME_FILTERS.map((chip) => {
          const active = value === chip.key;
          return (
            <TouchableOpacity
              key={chip.key}
              onPress={() => onChange?.(chip.key)}
              style={{
                paddingHorizontal: 14,
                height: 32,
                borderRadius: 999,
                backgroundColor: active ? LUMA.accent : "transparent",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text
                style={{
                  color: "#fff",
                  fontSize: 12,
                  fontFamily: active ? FONT.heading : FONT.headingMedium,
                  letterSpacing: 0.2,
                }}
              >
                {chip.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topChrome: {
    backgroundColor: LUMA.bg,
    zIndex: 2,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: H_PAD,
    gap: 8,
    marginBottom: 10,
  },
  searchBar: {
    flex: 1,
    height: 42,
    borderRadius: 999,
    backgroundColor: "#222226",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    gap: 8,
  },
  filterBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  mapShell: {
    flex: 1,
    overflow: "hidden",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    backgroundColor: "#E8E8E8",
  },
  searchAreaBtn: {
    position: "absolute",
    alignSelf: "center",
    top: 14,
    backgroundColor: "rgba(20,20,22,0.88)",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  searchAreaText: {
    color: "#fff",
    fontSize: 13,
    fontFamily: FONT.side,
  },
  gpsBtn: {
    position: "absolute",
    top: 14,
    right: 14,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(20,20,22,0.92)",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingBadge: {
    position: "absolute",
    top: 64,
    alignSelf: "center",
    backgroundColor: "rgba(0,0,0,0.55)",
    padding: 8,
    borderRadius: 999,
  },
  carouselWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  card: {
    backgroundColor: "#2A2A2E",
    borderRadius: 18,
    padding: 14,
  },
  cardTitle: {
    color: LUMA.text,
    fontSize: 15,
    fontFamily: FONT.sideBold,
    lineHeight: 20,
  },
  cardMeta: {
    color: LUMA.textDim,
    fontSize: 12,
    fontFamily: FONT.body,
    marginTop: 3,
  },
  cardThumb: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: LUMA.surfaceAlt,
  },
  cardThumbFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  cardFooter: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardAttendees: {
    color: LUMA.textDim,
    fontSize: 12,
    fontFamily: FONT.body,
    marginLeft: 8,
  },
  backListBtn: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: LUMA.accent,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  backListText: {
    color: "#fff",
    fontSize: 13,
    fontFamily: FONT.sideBold,
  },
  emptyMapHint: {
    position: "absolute",
    alignSelf: "center",
    backgroundColor: "rgba(0,0,0,0.7)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  attendeeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#111",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    marginBottom: 4,
  },
  attendeeBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontFamily: FONT.sideBold,
  },
  pinBody: {
    backgroundColor: ORANGE,
    borderWidth: 3,
    borderColor: "#111",
  },
  pinStem: {
    width: 4,
    height: 8,
    backgroundColor: "#111",
    marginTop: -2,
  },
  pinTip: {
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderTopWidth: 8,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#111",
    marginTop: -1,
  },
});
