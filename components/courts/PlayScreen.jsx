import { Ionicons } from "@expo/vector-icons";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  BackHandler,
  Dimensions,
  Easing,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View } from "react-native";
import Reanimated, { runOnJS, useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import PlayBottomNavBar from "./PlayBottomNavBar";
import PlaySearchTab from "./PlaySearchTab";
import Text, { FONT } from "./PlayText";
import VenueFilterSheet from "./VenueFilterSheet";
import {
  EMPTY_FILTERS,
  VENUE_CHIPS,
  applyVenueFilters,
  chipSelected,
  filterCount,
  toggleChip,
  venuesForPlace } from "./venueFilters";
import { useVenueDetail } from "./VenueDetailContext";
import { useHomeTheme } from "./usePlayTheme";
import { fetchLiveVenues, getCourtsCatalogBaseUrl } from "./courtsApi";
import { presentLiveVenue } from "./playVenue";
import { useSectionBackStack } from "@/lib/useSectionBackStack";
import { NEARBY_RADIUS_KM } from "./locationService";
import { usePlace } from "./PlaceContext";
import { LocationPickerHost, useLocationPicker } from "./useLocationPicker";

const LIVE_IMAGE = require("../../assets/play/venue-rooftop-court.png");
const BANNER = require("../../assets/play/play-section-banner.png");
const BANNER_COLOR = "#358F78";

const WINDOW = Dimensions.get("window");
const SCREEN = Dimensions.get("screen");
const { width: SCREEN_W } = WINDOW;
const SPORT_CARD = Math.round(SCREEN_W * 0.3);
const CARD_W = SCREEN_W - 32;
const VENUE_IMAGE_H = Math.round(CARD_W * 0.62);

function offersSport(venue, sport) {
  const names = (venue.sports || []).map((item) => String(item).toLowerCase());
  const needles = sport.match || [sport.label.toLowerCase()];
  const blocked = sport.exclude || [];
  return names.some((name) => {
    if (blocked.some((word) => name.includes(word))) return false;
    return needles.some((word) => name.includes(word));
  });
}

function slideKey(source) {
  if (source == null || source === "") return "";
  if (typeof source === "number") return `asset:${source}`;
  if (typeof source === "string") return source;
  return source.uri || "";
}

function venueSlides(venue) {
  if (venue.photos?.length) return venue.photos;
  return [venue.image || LIVE_IMAGE];
}

function VenueCardPhotos({ photos, onOpen }) {
  const [index, setIndex] = useState(0);
  const onScroll = (event) => {
    const next = Math.round(event.nativeEvent.contentOffset.x / CARD_W);
    const clamped = Math.max(0, Math.min(next, photos.length - 1));
    setIndex((current) => (current === clamped ? current : clamped));
  };

  return (
    <View style={styles.venuePhotoWrap}>
      <FlatList
        data={photos}
        horizontal
        pagingEnabled
        nestedScrollEnabled
        directionalLockEnabled
        showsHorizontalScrollIndicator={false}
        scrollEnabled={photos.length > 1}
        keyExtractor={(photo, photoIndex) => `${slideKey(photo)}-${photoIndex}`}
        getItemLayout={(_, photoIndex) => ({ length: CARD_W, offset: CARD_W * photoIndex, index: photoIndex })}
        onScroll={onScroll}
        scrollEventThrottle={16}
        renderItem={({ item }) => (
          <Pressable onPress={onOpen}>
            <Image source={item} style={styles.venuePhoto} resizeMode="cover" />
          </Pressable>
        )}
      />
      {photos.length > 1 ? (
        <View style={styles.dots} pointerEvents="none">
          {photos.map((photo, photoIndex) => (
            <View
              key={`${slideKey(photo)}-dot-${photoIndex}`}
              style={[styles.dot, photoIndex === index && styles.dotActive]}
            />
          ))}
        </View>
      ) : null}
      <View style={styles.bookmark} pointerEvents="none">
        <Ionicons name="bookmark-outline" size={16} color="#FFFFFF" />
      </View>
    </View>
  );
}

const ACCENT = "#FF005B";

const SPORT_ROWS = [
  [
    {
      id: "badminton",
      label: "Badminton",
      color: "#0C4A6E",
      image: require("../../assets/play/card-badminton-flat.jpg") },
    {
      id: "football",
      label: "Football",
      match: ["football", "futsal"],
      color: "#FFFFFF",
      image: require("../../assets/play/card-football-flat-v2.jpg") },
    {
      id: "pickleball",
      label: "Pickleball",
      color: "#FFFFFF",
      image: require("../../assets/play/card-pickleball-v7.jpg") },
    {
      id: "table-tennis",
      label: "Table tennis",
      match: ["table tennis"],
      color: "#FFFFFF",
      image: require("../../assets/play/card-table-tennis-flat-v2.jpg") },
    {
      id: "padel",
      label: "Padel",
      color: "#FFFFFF",
      image: require("../../assets/play/card-padel-v3.jpg") },
    {
      id: "tennis",
      label: "Tennis",
      exclude: ["table"],
      color: "#FFFFFF",
      image: require("../../assets/play/card-tennis-flat.jpg") },
    {
      id: "volleyball",
      label: "Volleyball",
      color: "#FFFFFF",
      image: require("../../assets/play/card-volleyball-flat.jpg") },
  ],
  [
    {
      id: "swimming",
      label: "Swimming",
      match: ["swim"],
      color: "#0369A1",
      image: require("../../assets/play/card-swimming.png") },
    {
      id: "cricket-nets",
      label: "Cricket nets",
      match: ["cricket"],
      exclude: ["box"],
      color: "#D9F99D",
      bg: "#14532D",
      image: require("../../assets/play/card-cricket-nets-v3.png") },
    {
      id: "basketball",
      label: "Basketball",
      color: "#FFFFFF",
      image: require("../../assets/play/card-basketball-flat.jpg") },
    {
      id: "box-cricket",
      label: "Box cricket",
      match: ["box cricket"],
      color: "#14532D",
      image: require("../../assets/play/card-box-cricket.png") },
    {
      id: "snooker",
      label: "Snooker",
      color: "#F9A8D4",
      image: require("../../assets/play/card-snooker-flat.jpg") },
    {
      id: "pool",
      label: "Pool",
      match: ["pool", "billiard"],
      exclude: ["swim"],
      color: "#FBBF24",
      image: require("../../assets/play/card-pool-flat.jpg") },
  ],
];

function VenueCardSkeleton({ colors }) {
  const bone = colors.surfaceMuted;
  return (
    <View style={styles.venue}>
      <View style={[styles.venuePhotoWrap, { backgroundColor: bone }]} />
      <View style={styles.venueBody}>
        <View style={styles.venueCopy}>
          <View style={[styles.skelLine, { width: "72%", height: 16, backgroundColor: bone }]} />
          <View style={[styles.skelLine, { width: "48%", height: 12, marginTop: 8, backgroundColor: bone }]} />
        </View>
        <View style={styles.rating}>
          <View style={[styles.skelLine, { width: 40, height: 22, borderRadius: 6, backgroundColor: bone }]} />
          <View style={[styles.skelLine, { width: 36, height: 10, marginTop: 6, backgroundColor: bone }]} />
        </View>
      </View>
      <View style={styles.tags}>
        <View style={[styles.skelTag, { backgroundColor: bone }]} />
        <View style={[styles.skelTag, { width: 72, backgroundColor: bone }]} />
        <View style={[styles.skelTag, { width: 56, backgroundColor: bone }]} />
      </View>
    </View>
  );
}

function VenueCard({ venue, venues, colors }) {
  const { openVenue } = useVenueDetail();
  return (
    <View style={styles.venue}>
      <VenueCardPhotos photos={venueSlides(venue)} onOpen={() => openVenue(venue, venues)} />
      <Pressable className="active:opacity-95" onPress={() => openVenue(venue, venues)}>
        <View style={styles.venueBody}>
          <View style={styles.venueCopy}>
            <Text style={[styles.venueName, { color: colors.text }]} numberOfLines={1}>
              {venue.name}
            </Text>
            <Text style={[styles.venueMeta, { color: colors.textSecondary }]} numberOfLines={1}>
              {venue.distance} • {venue.area}
            </Text>
          </View>
          <View style={styles.rating}>
            <View style={styles.ratingScore}>
              <Text style={styles.ratingScoreText}>{venue.rating}</Text>
              <Ionicons name="star" size={10} color="#FFFFFF" />
            </View>
            <Text style={styles.ratingBrand}>Google</Text>
            <Text style={[styles.ratingCount, { color: colors.textMuted }]}>{venue.ratings}</Text>
          </View>
        </View>
        <View style={styles.tags}>
          {(venue.sports || []).map((sport) => (
            <View
              key={sport}
              style={[styles.tag, { borderColor: colors.borderStrong, backgroundColor: colors.surface }]}
            >
              <Text style={[styles.tagText, { color: colors.textSecondary }]}>{sport}</Text>
            </View>
          ))}
        </View>
      </Pressable>
    </View>
  );
}

function SportVenuesPage({ sport, venues, place, onClose }) {
  const insets = useSafeAreaInsets();
  const { colors } = useHomeTheme();
  const matches = useMemo(() => venues.filter((venue) => offersSport(venue, sport)), [venues, sport]);
  const slide = useRef(new Animated.Value(SCREEN.width)).current;
  const closing = useRef(false);

  useEffect(() => {
    const anim = Animated.timing(slide, {
      toValue: 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [slide]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    Animated.timing(slide, {
      toValue: SCREEN.width,
      duration: 140,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true }).start(({ finished }) => {
      if (finished) onClose();
    });
  };

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      hardwareAccelerated
      onRequestClose={close}
    >
      <Animated.View
        style={[
          styles.sportPage,
          { backgroundColor: colors.bg, transform: [{ translateX: slide }] },
        ]}
      >
        <View style={[styles.sportHeader, { paddingTop: insets.top, backgroundColor: colors.bg }]}>
          <Pressable onPress={close} style={styles.homeBtn} hitSlop={10}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {sport.label}
            </Text>
            <Text style={[styles.location, { color: colors.textSecondary }]} numberOfLines={1}>
              {place}
            </Text>
          </View>
        </View>
        <ScrollView
          style={styles.sportList}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom }}
        >
          {matches.length === 0 ? (
            <Text style={[styles.emptySport, { color: colors.textSecondary }]}>
              No {sport.label.toLowerCase()} venues near you yet.
            </Text>
          ) : (
            matches.map((venue) => <VenueCard key={venue.id} venue={venue} venues={matches} colors={colors} />)
          )}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const PlayHome = memo(function PlayHome({
  catalog,
  loading,
  place,
  origin,
  onClose,
  onPickSport,
  navHidden,
  onPressLocation,
  banner,
  sportRows }) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useHomeTheme();
  const [headerSolid, setHeaderSolid] = useState(false);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const headerFlag = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y;
      const solid = y > 8 ? 1 : 0;
      if (solid !== headerFlag.value) {
        headerFlag.value = solid;
        runOnJS(setHeaderSolid)(solid === 1);
      }
    } });
  const [filterOpen, setFilterOpen] = useState(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!filterOpen) return false;
      setFilterOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [filterOpen]);
  const shownVenues = useMemo(() => applyVenueFilters(catalog, filters, origin), [catalog, filters, origin]);
  const activeFilters = filterCount(filters);

  return (
    <>
      <Reanimated.ScrollView
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={onScroll}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 96 }}
      >
        <View
          style={[
            styles.bannerWrap,
            { height: SCREEN_W - 32, marginTop: insets.top + 68 },
          ]}
        >
          <Image
            source={banner?.imageUrl ? { uri: banner.imageUrl } : BANNER}
            style={styles.banner}
            resizeMode="cover"
          />
        </View>

        <View style={styles.gamesHead}>
          <View style={[styles.gamesLine, { backgroundColor: colors.borderStrong }]} />
          <Text style={[styles.gamesLabel, { color: colors.textSecondary }]}>
            PLAY YOUR GAME
          </Text>
          <View style={[styles.gamesLine, { backgroundColor: colors.borderStrong }]} />
        </View>

        {(sportRows || SPORT_ROWS).map((row, index) => (
          <ScrollView
            key={index}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.sportsRow}
          >
            {row.map((sport) => (
              <Pressable
                key={sport.id}
                onPress={() => onPickSport(sport)}
                style={[
                  styles.sportCard,
                  sport.bg ? { backgroundColor: sport.bg } : null,
                ]}
                className="active:opacity-90"
              >
                <Image
                  source={sport.image}
                  style={[
                    styles.sportImage,
                    sport.shift ? { transform: [{ translateY: sport.shift }] } : null,
                  ]}
                  resizeMode="cover"
                />
                <Text style={[styles.sportName, { color: sport.color }]} numberOfLines={2}>
                  {sport.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ))}

        <View style={styles.venuesHead}>
          <View style={[styles.gamesLine, { backgroundColor: colors.borderStrong }]} />
          <Text style={[styles.gamesLabel, { color: colors.textSecondary }]}>
            ALL SPORTS VENUES
          </Text>
          <View style={[styles.gamesLine, { backgroundColor: colors.borderStrong }]} />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filters}
        >
          <Pressable
            onPress={() => setFilterOpen(true)}
            style={[
              styles.chip,
              {
                borderColor: activeFilters ? ACCENT : colors.borderStrong,
                backgroundColor: activeFilters ? (isDark ? "rgba(255,0,91,0.16)" : "#FFF0F5") : colors.surface },
            ]}
            className="active:opacity-80"
          >
            <Ionicons name="options-outline" size={14} color={activeFilters ? ACCENT : colors.text} />
            <Text style={[styles.chipText, { color: activeFilters ? ACCENT : colors.text }]}>
              {activeFilters ? `Filters (${activeFilters})` : "Filters"}
            </Text>
            <Ionicons name="chevron-down" size={14} color={activeFilters ? ACCENT : colors.textSecondary} />
          </Pressable>
          {VENUE_CHIPS.map((chip) => {
            const on = chipSelected(filters, chip);
            return (
              <Pressable
                key={chip.id}
                onPress={() => setFilters((current) => toggleChip(current, chip))}
                style={[
                  styles.chip,
                  {
                    borderColor: on ? ACCENT : colors.borderStrong,
                    backgroundColor: on ? (isDark ? "rgba(255,0,91,0.16)" : "#FFF0F5") : colors.surface },
                ]}
                className="active:opacity-80"
              >
                <Text style={[styles.chipText, { color: on ? ACCENT : colors.text }]}>{chip.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {loading ? (
          <>
            <VenueCardSkeleton colors={colors} />
            <VenueCardSkeleton colors={colors} />
            <VenueCardSkeleton colors={colors} />
          </>
        ) : shownVenues.length === 0 ? (
          <Text style={[styles.emptySport, { color: colors.textSecondary }]}>
            No venues match these filters.
          </Text>
        ) : (
          shownVenues.map((venue) => (
            <VenueCard key={venue.id} venue={venue} venues={shownVenues} colors={colors} />
          ))
        )}
      </Reanimated.ScrollView>

      <View
        style={[
          styles.header,
          { paddingTop: insets.top + 6 },
          headerSolid && { backgroundColor: colors.bg },
        ]}
        pointerEvents="box-none"
      >
        <Pressable onPress={onClose} style={styles.homeBtn} hitSlop={10}>
          <Ionicons name="home-outline" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.headerText} pointerEvents="box-none">
          <Text style={[styles.title, { color: colors.text }]}>Play</Text>
          <Pressable onPress={onPressLocation} style={styles.locationRow} className="active:opacity-80">
            <Text style={[styles.location, { color: colors.textSecondary }]} numberOfLines={1}>
              {place}
            </Text>
            <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
          </Pressable>
        </View>
        <View style={{ width: 36 }} />
      </View>
      <VenueFilterSheet
        visible={filterOpen}
        value={filters}
        onClose={() => setFilterOpen(false)}
        onApply={(next) => {
          setFilters(next);
          setFilterOpen(false);
        }}
        onClear={() =>
          setFilters({ sort: null, sports: [], courts: [], rating: null, near: false })
        }
      />
    </>
  );
});

export default function PlayScreen({
  onClose,
  initialTab = "courts",
  initialSearchQuery = "",
  initialVenueId = "",
}) {
  const { colors } = useHomeTheme();
  const [sportPage, setSportPage] = useState(null);
  const { playlist, slotsVenue, closeVenue, closeSlots, openVenue } = useVenueDetail();
  const venueOpen = playlist.length > 0;
  const navHidden = useSharedValue(0);
  const locationPicker = useLocationPicker();
  const { place: activePlace } = usePlace();
  const headerPlace = locationPicker.place;
  const [liveVenues, setLiveVenues] = useState([]);
  const [venuesLoading, setVenuesLoading] = useState(() => Boolean(getCourtsCatalogBaseUrl()));
  const openedVenueRef = useRef("");
  const catalog = useMemo(
    () => venuesForPlace(liveVenues, activePlace, NEARBY_RADIUS_KM),
    [activePlace, liveVenues]
  );
  const origin =
    activePlace?.mode === "gps" &&
    Number.isFinite(activePlace.latitude) &&
    Number.isFinite(activePlace.longitude)
      ? { latitude: activePlace.latitude, longitude: activePlace.longitude }
      : null;
  const openSport = useCallback((sport) => setSportPage(sport), []);
  const closeSport = useCallback(() => setSportPage(null), []);
  const leaveCourts = useCallback(() => {
    onClose?.();
  }, [onClose]);

  const locationPickerOpen = locationPicker.pickerVisible;
  const locationPermissionOpen = locationPicker.permissionVisible;
  const closeLocationPickerSheet = locationPicker.closePicker;
  const closeLocationPermission = locationPicker.closePermission;

  const interceptCourtsBack = useCallback(() => {
    // Step order: city picker → permission sheet → slots → venue → sport list → tabs → leave
    if (locationPickerOpen) {
      closeLocationPickerSheet();
      return true;
    }
    if (locationPermissionOpen) {
      closeLocationPermission();
      return true;
    }
    if (slotsVenue) {
      closeSlots();
      return true;
    }
    if (venueOpen) {
      closeVenue();
      return true;
    }
    if (sportPage) {
      closeSport();
      return true;
    }
    return false;
  }, [
    locationPickerOpen,
    locationPermissionOpen,
    closeLocationPickerSheet,
    closeLocationPermission,
    slotsVenue,
    venueOpen,
    sportPage,
    closeSlots,
    closeVenue,
    closeSport,
  ]);

  const startTab =
    initialTab === "search" || initialTab === "bookings" || initialTab === "profile"
      ? initialTab
      : "courts";
  const { activeTab, openTab } = useSectionBackStack({
    initialTab: startTab,
    onLeave: leaveCourts,
    interceptBack: interceptCourtsBack,
  });

  const handleTabChange = useCallback(
    (tab) => {
      if (tab === "home") {
        leaveCourts();
        return;
      }
      openTab(tab);
    },
    [leaveCourts, openTab]
  );

  useEffect(() => {
    let mounted = true;
    if (!getCourtsCatalogBaseUrl()) {
      setLiveVenues([]);
      setVenuesLoading(false);
      return () => {
        mounted = false;
      };
    }
    setVenuesLoading(true);
    fetchLiveVenues()
      .then((data) => {
        if (!mounted) return;
        setLiveVenues((data.venues || []).map(presentLiveVenue));
      })
      .catch(() => {
        if (mounted) setLiveVenues([]);
      })
      .finally(() => {
        if (mounted) setVenuesLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (activeTab !== "courts") navHidden.value = 0;
  }, [activeTab, navHidden]);

  // Deep-link from Home search: open venue details once catalog is ready
  useEffect(() => {
    const id = String(initialVenueId || "").trim();
    if (!id || !liveVenues.length) return;
    if (openedVenueRef.current === id) return;
    const venue = liveVenues.find((v) => String(v.id) === id);
    if (!venue) return;
    openedVenueRef.current = id;
    openVenue(venue, liveVenues);
  }, [initialVenueId, liveVenues, openVenue]);

  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      {activeTab === "search" ? (
        <PlaySearchTab
          venues={liveVenues}
          loading={venuesLoading}
          initialQuery={initialSearchQuery}
        />
      ) : null}
      {activeTab === "courts" ? (
        <PlayHome
          catalog={catalog}
          loading={venuesLoading}
          place={headerPlace}
          origin={origin}
          onClose={onClose}
          onPickSport={openSport}
          navHidden={navHidden}
          onPressLocation={locationPicker.open}
          banner={null}
          sportRows={SPORT_ROWS}
        />
      ) : null}

      <PlayBottomNavBar
        activeTab={activeTab}
        onTabChange={handleTabChange}
        onHomePress={leaveCourts}
        hidden={navHidden}
      />
      {sportPage ? (
        <SportVenuesPage
          sport={sportPage}
          venues={catalog}
          place={headerPlace}
          onClose={closeSport}
        />
      ) : null}
      <LocationPickerHost picker={locationPicker} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1 },
  header: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 8 },
  homeBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center" },
  headerText: {
    flex: 1,
    marginLeft: 4 },
  title: {
    fontSize: 20,
    lineHeight: 24,
    fontFamily: FONT.heading,
    letterSpacing: 0.2 },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginTop: -1 },
  location: {
    fontSize: 13,
    lineHeight: 16,
    maxWidth: "80%",
    fontFamily: FONT.body },
  bannerWrap: {
    marginHorizontal: 16,
    borderRadius: 28,
    overflow: "hidden" },
  banner: {
    width: "100%",
    height: "100%",
    backgroundColor: BANNER_COLOR },
  venuesHead: {
    marginTop: 22,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    gap: 12 },
  filters: {
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8 },
  chipText: {
    fontSize: 13 },
  venue: {
    marginTop: 14,
    marginHorizontal: 16 },
  skelLine: {
    borderRadius: 6 },
  skelTag: {
    width: 88,
    height: 28,
    borderRadius: 999 },
  venuePhotoWrap: {
    height: VENUE_IMAGE_H,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#111111" },
  venuePhoto: {
    width: CARD_W,
    height: VENUE_IMAGE_H },
  bookmark: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(17,17,17,0.55)" },
  dots: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 10,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 5 },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.45)" },
  dotActive: {
    backgroundColor: "#FFFFFF" },
  venueBody: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingTop: 10 },
  venueCopy: {
    flex: 1 },
  venueName: {
    fontSize: 16,
    fontFamily: FONT.headingSemi,
    letterSpacing: 0.2 },
  venueMeta: {
    marginTop: 3,
    fontSize: 13,
    fontFamily: FONT.body },
  rating: {
    alignItems: "flex-end" },
  ratingScore: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#16A34A",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3 },
  ratingScoreText: {
    color: "#FFFFFF",
    fontSize: 12 },
  ratingBrand: {
    marginTop: 3,
    color: "#4285F4",
    fontSize: 11 },
  ratingCount: {
    marginTop: 1,
    fontSize: 11 },
  tags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    paddingTop: 10 },
  tag: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6 },
  tagText: {
    fontSize: 12 },
  gamesHead: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    gap: 12 },
  gamesLine: {
    flex: 1,
    height: 1 },
  gamesLabel: {
    fontSize: 13,
    letterSpacing: 1.4,
    fontFamily: FONT.headingSemi },
  sportsRow: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10 },
  sportCard: {
    width: SPORT_CARD,
    height: SPORT_CARD,
    borderRadius: 18,
    overflow: "hidden" },
  sportPage: {
    width: SCREEN.width,
    height: SCREEN.height },
  sportList: {
    flex: 1 },
  sportHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingBottom: 10 },
  emptySport: {
    marginTop: 18,
    marginHorizontal: 24,
    textAlign: "center",
    fontSize: 14,
    lineHeight: 20 },
  sportImage: {
    width: "100%",
    height: "100%" },
  sportName: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 8,
    fontSize: 14,
    lineHeight: 17,
    fontFamily: FONT.headingSemi,
    letterSpacing: 0.2 } });
