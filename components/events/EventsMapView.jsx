import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Dimensions,
  FlatList,
  Image,
  Modal,
  Platform,
  ScrollView,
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

const cleanHostLabel = (value) => {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw.includes("@")) return raw.split("@")[0].replace(/[._+-]+/g, " ").trim();
  return raw;
};

const getHostName = (ev, userProfiles = {}) => {
  const fromCreator = cleanHostLabel(ev?.creatorName);
  if (fromCreator) return fromCreator;

  const createdBy = ev?.createdBy;
  if (createdBy && typeof createdBy === "object") {
    return (
      cleanHostLabel(createdBy.username) ||
      cleanHostLabel(createdBy.name) ||
      cleanHostLabel(createdBy.fullname) ||
      cleanHostLabel(createdBy.email) ||
      "Host"
    );
  }

  const profile = createdBy ? userProfiles[String(createdBy)] : null;
  if (profile) {
    return (
      cleanHostLabel(profile.username) ||
      cleanHostLabel(profile.name) ||
      cleanHostLabel(profile.fullname) ||
      "Host"
    );
  }
  return "Host";
};

function getEventThumb(ev) {
  const photo = ev?.photos?.[0];
  const photoUrl = typeof photo === "string" ? photo : photo?.url;
  return (
    ev?.bannerUrl ||
    photoUrl ||
    ev?.recap?.coverPhotoUrl ||
    ev?.imageUrl ||
    ev?.coverImage ||
    null
  );
}

/** Pin layout sizes — tip sits at bottom center (map coordinate). */
const PIN_SIZE = 52;
const PIN_SIZE_SELECTED = 58;
const PIN_TIP = 9;
const PIN_STEM_H = 8;
const PIN_BADGE_H = 18;
const PIN_WRAP_W = 72;
const PIN_WRAP_H = PIN_BADGE_H + PIN_SIZE_SELECTED + PIN_STEM_H + PIN_TIP;

/**
 * Luma-style map pointer:
 * black people+count pill → round event image → stem → tip dot.
 * Rendered as a normal View overlay (Android Marker children are unreliable).
 */
function EventImagePin({ thumb, count = 0, selected = false }) {
  const size = selected ? PIN_SIZE_SELECTED : PIN_SIZE;
  const tip = selected ? 10 : PIN_TIP;

  return (
    <View
      pointerEvents="none"
      style={{
        width: PIN_WRAP_W,
        alignItems: "center",
      }}
    >
      <View
        style={{
          width: size,
          height: size,
          marginTop: PIN_BADGE_H - 6,
        }}
      >
        {count > 0 ? (
          <View style={styles.attendeeBadge}>
            <Ionicons name="people" size={12} color="#fff" />
            <Text style={styles.attendeeBadgeText}>{count}</Text>
          </View>
        ) : null}

        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 3,
            borderColor: selected ? LUMA.accent : "#1A1A1A",
            backgroundColor: ORANGE,
            overflow: "hidden",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {thumb ? (
            <Image
              source={{ uri: thumb }}
              style={{ width: size, height: size }}
              resizeMode="cover"
            />
          ) : (
            <View
              style={{
                width: size,
                height: size,
                backgroundColor: ORANGE,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="calendar" size={22} color="#fff" />
            </View>
          )}
        </View>
      </View>

      <View
        style={{
          width: 3,
          height: PIN_STEM_H,
          backgroundColor: "#1A1A1A",
          marginTop: -1,
        }}
      />
      <View
        style={{
          width: tip,
          height: tip,
          borderRadius: tip / 2,
          backgroundColor: ORANGE,
          borderWidth: 1.5,
          borderColor: "#1A1A1A",
          marginTop: -1,
        }}
      />
    </View>
  );
}

function MapGoingRow({ participants = [], userProfiles = {}, count = 0 }) {
  const labelCount = Math.max(0, Number(count) || participants.length || 0);
  const real = (participants || []).filter(Boolean).slice(0, 3);
  // If API only sends a count, still show stacked placeholders like Luma
  const shown =
    real.length > 0
      ? real
      : labelCount > 0
        ? Array.from({ length: Math.min(3, labelCount) }, (_, i) => ({
            userId: `placeholder-${i}`,
            name: "?",
          }))
        : [];

  if (labelCount <= 0 && shown.length === 0) return null;

  return (
    <View style={{ flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {shown.map((p, i) => {
          const profile = userProfiles?.[p.userId];
          const uri = profile?.profilePicture || p.profilePicture || p.avatar || null;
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
          if (uri && typeof uri === "string") {
            return <Image key={String(p.userId || i)} source={{ uri }} style={style} />;
          }
          return (
            <View key={String(p.userId || i)} style={style}>
              <Text style={{ color: "#fff", fontSize: 9, fontWeight: "700" }}>{initials}</Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.cardAttendees} numberOfLines={1}>
        {labelCount} going
      </Text>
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
  const thumb = getEventThumb(ev);
  const count = getParticipantCount(ev);
  const host = getHostName(ev, userProfiles);

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={() => onOpen?.(ev)}
      style={[styles.card, { width }]}
    >
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0, paddingRight: 2 }}>
          <Text numberOfLines={2} style={styles.cardTitle}>
            {ev.title}
          </Text>
          <Text numberOfLines={1} style={styles.cardMeta}>
            {formatLumaTime(ev.date, ev.time)}
          </Text>
          <Text numberOfLines={1} style={styles.cardHost}>
            by {host}
          </Text>
        </View>
        <View style={styles.cardThumbWrap}>
          {thumb && typeof thumb === "string" ? (
            <Image source={{ uri: thumb }} style={styles.cardThumb} resizeMode="cover" />
          ) : (
            <View style={[styles.cardThumb, styles.cardThumbFallback]}>
              <Ionicons name="calendar" size={22} color={LUMA.textFaint} />
            </View>
          )}
        </View>
      </View>

      <View style={styles.cardFooter}>
        <MapGoingRow
          participants={ev?.participants}
          userProfiles={userProfiles}
          count={count}
        />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginLeft: 10 }}>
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
  /** Screen positions for overlay pins { [id]: { x, y } } */
  const [pinScreens, setPinScreens] = useState({});
  const projectRaf = useRef(null);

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

  const projectPins = useCallback(async () => {
    const map = mapRef.current;
    if (!map || !points.length) {
      setPinScreens({});
      return;
    }
    const next = {};
    await Promise.all(
      points.map(async (ev) => {
        const id = String(ev._id || ev.id);
        if (!ev.__map) return;
        try {
          const pt = await map.pointForCoordinate(ev.__map);
          if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
            next[id] = { x: pt.x, y: pt.y };
          }
        } catch {
          // ignore projection failures mid-gesture
        }
      }),
    );
    setPinScreens(next);
  }, [points]);

  const scheduleProjectPins = useCallback(() => {
    if (projectRaf.current) return;
    projectRaf.current = requestAnimationFrame(() => {
      projectRaf.current = null;
      projectPins();
    });
  }, [projectPins]);

  useEffect(() => {
    if (!visible || !points.length) {
      setPinScreens({});
      return undefined;
    }
    const t = setTimeout(() => projectPins(), 450);
    return () => {
      clearTimeout(t);
      if (projectRaf.current) {
        cancelAnimationFrame(projectRaf.current);
        projectRaf.current = null;
      }
    };
  }, [visible, points, projectPins, selectedId]);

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
        setTimeout(() => projectPins(), 320);
      }
    },
    [points, projectPins],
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
    setTimeout(() => projectPins(), 320);
  }, [userLocation, initialRegion, projectPins]);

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
          onMapReady={() => {
            setTimeout(() => projectPins(), 200);
          }}
          onRegionChange={() => {
            scheduleProjectPins();
          }}
          onRegionChangeComplete={(r) => {
            setRegion(r);
            setRegionDirty(true);
            projectPins();
          }}
        >
          {/* Invisible native markers — hit targets only (custom views break on Android) */}
          {points.map((ev) => {
            const id = String(ev._id || ev.id);
            return (
              <Marker
                key={`hit-${id}`}
                identifier={id}
                coordinate={ev.__map}
                opacity={0}
                tracksViewChanges={false}
                anchor={{ x: 0.5, y: 1 }}
                onPress={() => {
                  const idx = points.findIndex((p) => String(p._id || p.id) === id);
                  goToIndex(idx);
                }}
              />
            );
          })}
        </MapView>

        {/* Visible Luma pins as overlays — always paint correctly */}
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {points.map((ev) => {
            const id = String(ev._id || ev.id);
            const screen = pinScreens[id];
            if (!screen) return null;
            const selected = id === selectedId;
            const thumb = getEventThumb(ev);
            const count = getParticipantCount(ev);
            return (
              <TouchableOpacity
                key={`pin-${id}`}
                activeOpacity={0.92}
                onPress={() => {
                  const idx = points.findIndex((p) => String(p._id || p.id) === id);
                  goToIndex(idx);
                }}
                style={{
                  position: "absolute",
                  left: screen.x - PIN_WRAP_W / 2,
                  top: screen.y - PIN_WRAP_H,
                  width: PIN_WRAP_W,
                  height: PIN_WRAP_H,
                  zIndex: selected ? 20 : 5,
                  elevation: selected ? 20 : 5,
                }}
              >
                <EventImagePin
                  thumb={typeof thumb === "string" ? thumb : null}
                  count={count}
                  selected={selected}
                />
              </TouchableOpacity>
            );
          })}
        </View>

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
                  saved={!!savedEventIds[String(item._id)]}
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
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0 }}
      contentContainerStyle={{
        paddingHorizontal: H_PAD,
        gap: 8,
        paddingBottom: 12,
      }}
    >
      {TIME_FILTERS.map((chip) => {
        const active = value === chip.key;
        return (
          <TouchableOpacity
            key={chip.key}
            activeOpacity={0.85}
            onPress={() => onChange?.(chip.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={chip.label}
            style={{
              paddingHorizontal: 14,
              height: 32,
              borderRadius: 999,
              backgroundColor: active ? LUMA.accent : LUMA.chipIdle,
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
    </ScrollView>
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
    minHeight: 128,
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
    marginTop: 4,
  },
  cardHost: {
    color: LUMA.textFaint,
    fontSize: 12,
    fontFamily: FONT.bodyMedium,
    marginTop: 2,
  },
  cardThumbWrap: {
    width: 72,
    height: 72,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: LUMA.surfaceAlt,
  },
  cardThumb: {
    width: 72,
    height: 72,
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
    fontFamily: FONT.bodyMedium,
    marginLeft: 8,
    flexShrink: 1,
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
    position: "absolute",
    top: -10,
    left: -4,
    zIndex: 2,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#111111",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  attendeeBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontFamily: FONT.sideBold,
  },
});
