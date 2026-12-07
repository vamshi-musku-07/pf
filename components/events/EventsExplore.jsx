import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useMemo, useState } from "react";
import {
  Dimensions,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { fonts } from "@/constants/typography";
import { LUMA, formatLumaTime, OwnerPostMenu } from "@/components/events/EventsHome";
import EventsSearchOverlay from "@/components/events/EventsSearchOverlay";
import EventsFiltersSheet, {
  EXPLORE_FILTER_DEFAULTS,
} from "@/components/events/EventsFiltersSheet";
import EventsMapView from "@/components/events/EventsMapView";
import { ExploreSkeleton } from "@/components/events/EventsSkeleton";
import { isEventCancelled, isEventEnded } from "@/lib/eventPageHelpers";

const EMPTY_EVENTS_ICON = require("@/assets/images/events/explore-empty-events.png");
const RECENT_SEARCH_KEY = "events_explore_recent_searches_v1";

const H_PAD = 16;
const CARD_W = Dimensions.get("window").width - H_PAD * 2;

const FONT = {
  heading: fonts.oswaldBold,
  headingSemi: fonts.oswaldSemiBold,
  headingMedium: fonts.oswaldMedium,
  side: fonts.semiBold,
  sideBold: fonts.bold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
};

const TIME_FILTERS = [
  { key: "upcoming", label: "Upcoming" },
  { key: "today", label: "Today" },
  { key: "tomorrow", label: "Tomorrow" },
  { key: "weekend", label: "Weekend" },
];

/** Explore category chips — maps to event.category when possible */
export const EXPLORE_CATEGORIES = [
  { key: "all", label: "All Events", icon: require("@/assets/images/events/categories/cat-all-events.png"), match: null },
  { key: "groups", label: "New groups", icon: require("@/assets/images/events/categories/cat-new-groups.png"), match: "networking" },
  { key: "social", label: "Social Activities", icon: require("@/assets/images/events/categories/cat-social.png"), match: "social event" },
  { key: "hobbies", label: "Hobbies", icon: require("@/assets/images/events/categories/cat-hobbies.png"), match: "arts" },
  { key: "sports", label: "Sports", icon: require("@/assets/images/events/categories/cat-sports.png"), match: "sports" },
  { key: "travel", label: "Travel", icon: require("@/assets/images/events/categories/cat-travel.png"), match: "outdoor" },
  { key: "community", label: "Community", icon: require("@/assets/images/events/categories/cat-support.png"), match: "volunteer work" },
  { key: "games", label: "Games", icon: require("@/assets/images/events/categories/cat-games.png"), match: "gaming" },
  { key: "dancing", label: "Dancing", icon: require("@/assets/images/events/categories/cat-dancing.png"), match: "music" },
  { key: "support", label: "Support", icon: require("@/assets/images/events/categories/cat-support.png"), match: "fundraiser" },
  { key: "music", label: "Music", icon: require("@/assets/images/events/categories/cat-music.png"), match: "music" },
  { key: "arts", label: "Arts", icon: require("@/assets/images/events/categories/cat-arts.png"), match: "arts" },
  { key: "education", label: "Education", icon: require("@/assets/images/events/categories/cat-education.png"), match: "workshop" },
  { key: "food", label: "Food", icon: require("@/assets/images/events/categories/cat-social.png"), match: "food" },
  { key: "tech", label: "Tech", icon: require("@/assets/images/events/categories/cat-education.png"), match: "tech" },
  { key: "fitness", label: "Fitness", icon: require("@/assets/images/events/categories/cat-sports.png"), match: "fitness" },
];

const AVATAR_COLORS = ["#7C5CFF", "#0369A1", "#B45309", "#065F46", "#BE185D"];

const startOfDay = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

const isSameDay = (a, b) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

/**
 * Local calendar day for an event.
 * Avoids UTC off-by-one when `date` is "YYYY-MM-DD" or ISO midnight Z.
 */
const getEventLocalDay = (ev) => {
  if (!ev?.date) return null;
  const raw = ev.date;
  if (typeof raw === "string") {
    const m = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
    }
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return null;
  return startOfDay(d);
};

/** Saturday 00:00 of the current/next weekend (Sat–Sun). */
const getUpcomingWeekendStart = (today) => {
  const base = startOfDay(today);
  const day = base.getDay(); // 0 Sun … 6 Sat
  const start = new Date(base);
  if (day === 6) return start; // Saturday
  if (day === 0) {
    start.setDate(start.getDate() - 1); // back to Saturday
    return start;
  }
  start.setDate(start.getDate() + (6 - day)); // next Saturday
  return start;
};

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

const getParticipantCount = (ev) =>
  Number(ev?.participantCount ?? (Array.isArray(ev?.participants) ? ev.participants.length : 0)) || 0;

const filterByTime = (list, timeKey) => {
  const today = startOfDay(new Date());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const weekendStart = getUpcomingWeekendStart(today);
  const weekendEnd = new Date(weekendStart);
  weekendEnd.setDate(weekendEnd.getDate() + 2); // exclusive: Mon 00:00 after that weekend

  return (list || []).filter((ev) => {
    if (isEventCancelled(ev)) return false;
    // Keep same-day events visible under Today even if start time already passed
    if (timeKey !== "today" && isEventEnded(ev)) return false;

    const day = getEventLocalDay(ev);
    if (!day) return timeKey === "upcoming";

    if (timeKey === "today") return isSameDay(day, today);
    if (timeKey === "tomorrow") return isSameDay(day, tomorrow);
    if (timeKey === "weekend") {
      const t = day.getTime();
      return t >= weekendStart.getTime() && t < weekendEnd.getTime();
    }
    // upcoming — today and future (exclude already-ended earlier)
    return day.getTime() >= today.getTime() && !isEventEnded(ev);
  });
};

const filterByCategory = (list, catKey) => {
  if (!catKey || catKey === "all") return list;
  const cat = EXPLORE_CATEGORIES.find((c) => c.key === catKey);
  if (!cat?.match) return list;
  return (list || []).filter((ev) => String(ev?.category || "").toLowerCase() === cat.match);
};

const AvatarStack = ({ participants = [], userProfiles = {}, count }) => {
  const shown = (participants || []).slice(0, 3);
  const labelCount = Number(count) || participants.length || 0;
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <View style={{ flexDirection: "row" }}>
        {shown.map((p, i) => {
          const profile = userProfiles?.[p.userId];
          const uri = profile?.profilePicture;
          const initials = String(p.name || profile?.username || "?").slice(0, 1).toUpperCase();
          const style = {
            width: 20,
            height: 20,
            borderRadius: 10,
            borderWidth: 1.5,
            borderColor: LUMA.bg,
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
      {labelCount > 0 ? (
        <Text style={{ color: LUMA.textDim, fontSize: 11, fontFamily: FONT.bodyMedium, marginLeft: 8 }}>
          {labelCount} going
        </Text>
      ) : null}
    </View>
  );
};

const ExploreEventCard = ({
  ev,
  userProfiles,
  saved,
  isOwner = false,
  onOpen,
  onShare,
  onToggleSave,
  onEdit,
  onDelete,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const thumb = ev?.bannerUrl || ev?.photos?.[0]?.url || ev?.recap?.coverPhotoUrl || null;
  const count = getParticipantCount(ev);
  const host = getHostName(ev, userProfiles);

  return (
    <Pressable
      onPress={() => onOpen?.(ev)}
      style={{ marginHorizontal: H_PAD, marginBottom: 22 }}
    >
      <View
        style={{
          width: CARD_W,
          height: Math.round(CARD_W * 0.58),
          borderRadius: 18,
          overflow: "hidden",
          backgroundColor: LUMA.surfaceAlt,
        }}
      >
        {thumb ? (
          <Image source={{ uri: thumb }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#1A1A2E" }}>
            <Ionicons name="calendar" size={36} color={LUMA.textFaint} />
          </View>
        )}

        <View style={{ position: "absolute", top: 12, right: 12, flexDirection: "row", gap: 8 }}>
          {isOwner ? (
            <TouchableOpacity
              onPress={() => setMenuOpen(true)}
              style={{
                width: 34,
                height: 34,
                borderRadius: 17,
                backgroundColor: "rgba(0,0,0,0.45)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="ellipsis-horizontal" size={16} color="#fff" />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            onPress={() => onShare?.(ev)}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: "rgba(0,0,0,0.45)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="share-outline" size={16} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => onToggleSave?.(ev)}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: "rgba(0,0,0,0.45)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name={saved ? "heart" : "heart-outline"}
              size={16}
              color={saved ? LUMA.heart : "#fff"}
            />
          </TouchableOpacity>
        </View>
      </View>

      <OwnerPostMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        onEdit={() => onEdit?.(ev)}
        onDelete={() => onDelete?.(ev)}
      />

      <Text
        numberOfLines={2}
        style={{
          color: LUMA.text,
          fontSize: 15,
          fontFamily: FONT.sideBold,
          marginTop: 10,
          lineHeight: 20,
        }}
      >
        {ev.title}
      </Text>
      <Text
        numberOfLines={1}
        style={{ color: LUMA.textDim, fontSize: 12, fontFamily: FONT.body, marginTop: 4 }}
      >
        {formatLumaTime(ev.date, ev.time)}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 3, flexWrap: "wrap" }}>
        <Text style={{ color: LUMA.textFaint, fontSize: 12, fontFamily: FONT.body }} numberOfLines={1}>
          {ev.location ? `${String(ev.location).slice(0, 24)}${String(ev.location).length > 24 ? "…" : ""} • ` : ""}
          by {host}
        </Text>
        <Text style={{ color: LUMA.textFaint, fontSize: 12, fontFamily: FONT.bodyMedium }}> • 4.7 </Text>
        <Ionicons name="star" size={11} color="#FF5C8A" />
      </View>
      <View style={{ marginTop: 8 }}>
        <AvatarStack participants={ev.participants} userProfiles={userProfiles} count={count} />
      </View>
    </Pressable>
  );
};

/**
 * Luma-style Explore tab: search, time chips, 3D categories, large event cards, See map.
 */
export default function EventsExplore({
  events = [],
  userProfiles = {},
  savedEventIds = {},
  searchInput = "",
  onSearchChange,
  locationLabel = "",
  loading = false,
  refreshing = false,
  onRefresh,
  onOpenEvent,
  onShareEvent,
  onToggleSave,
  onEditEvent,
  onDeleteEvent,
  currentUserId = null,
  onSeeMap,
  onBrowseGroups,
  userLocation = null,
  onSearchMapArea,
}) {
  const [timeFilter, setTimeFilter] = useState("upcoming");
  const [category, setCategory] = useState("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [advancedFilters, setAdvancedFilters] = useState({ ...EXPLORE_FILTER_DEFAULTS });
  const [locationFilter, setLocationFilter] = useState("");
  const [recentSearches, setRecentSearches] = useState([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(RECENT_SEARCH_KEY);
        if (!cancelled && raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setRecentSearches(parsed.slice(0, 12));
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistRecent = async (next) => {
    setRecentSearches(next);
    try {
      await AsyncStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(next.slice(0, 12)));
    } catch {
      /* ignore */
    }
  };

  const pushRecent = (entry) => {
    const q = typeof entry === "string" ? entry : entry?.query;
    if (!q) return;
    const next = [
      { query: q, tab: entry?.tab || "events" },
      ...recentSearches.filter((r) => {
        const label = typeof r === "string" ? r : r?.query;
        return label !== q;
      }),
    ].slice(0, 12);
    persistRecent(next);
  };

  const filtered = useMemo(() => {
    let list = filterByTime(events, timeFilter);
    list = filterByCategory(list, category);
    const q = String(searchInput || "").trim().toLowerCase();
    const loc = String(locationFilter || "").trim().toLowerCase();
    if (q) {
      list = list.filter((ev) => {
        const blob = `${ev.title || ""} ${ev.location || ""} ${getHostName(ev, userProfiles)} ${ev.category || ""}`.toLowerCase();
        return blob.includes(q);
      });
    }
    if (loc) {
      list = list.filter((ev) => String(ev.location || "").toLowerCase().includes(loc));
    }
    return list;
  }, [events, timeFilter, category, searchInput, locationFilter, userProfiles]);

  return (
    <View style={{ flex: 1, backgroundColor: LUMA.bg }}>
      {/* Search + filter */}
      {/* Search — match Luma: tall pill + filter icon */}
      <View
        style={{
          paddingHorizontal: H_PAD,
          paddingTop: 6,
          paddingBottom: 14,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        }}
      >
        <Pressable
          onPress={() => setSearchOpen(true)}
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            backgroundColor: LUMA.surfaceAlt,
            borderRadius: 999,
            paddingHorizontal: 16,
            height: 46,
          }}
        >
          <Ionicons name="search" size={18} color={LUMA.textDim} />
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              marginLeft: 10,
              color: searchInput ? LUMA.text : LUMA.textFaint,
              fontSize: 15,
              fontFamily: FONT.body,
            }}
          >
            {searchInput || "Search events or groups..."}
          </Text>
          {!!searchInput && (
            <TouchableOpacity
              onPress={() => {
                onSearchChange?.("");
                setLocationFilter("");
              }}
              hitSlop={10}
            >
              <Ionicons name="close-circle" size={18} color={LUMA.textFaint} />
            </TouchableOpacity>
          )}
        </Pressable>
        <TouchableOpacity
          onPress={() => setFiltersOpen(true)}
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: "center",
            justifyContent: "center",
          }}
          accessibilityLabel="Filters"
        >
          <Ionicons name="options-outline" size={22} color={LUMA.text} />
        </TouchableOpacity>
      </View>

      {/* Time chips — comfortable pill height + gap below */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0 }}
        contentContainerStyle={{
          paddingHorizontal: H_PAD,
          gap: 8,
          paddingBottom: 16,
        }}
      >
        {TIME_FILTERS.map((chip) => {
          const active = timeFilter === chip.key;
          return (
            <TouchableOpacity
              key={chip.key}
              activeOpacity={0.85}
              onPress={() => setTimeFilter(chip.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={chip.label}
              style={{
                paddingHorizontal: 16,
                height: 36,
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
                  fontFamily: active ? FONT.headingSemi : FONT.headingMedium,
                  letterSpacing: 0.2,
                }}
              >
                {chip.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Category icons — ~40px icons, readable labels, roomy columns */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{
          paddingHorizontal: H_PAD,
          gap: 12,
          paddingBottom: 12,
        }}
      >
        {EXPLORE_CATEGORIES.map((cat) => {
          const active = category === cat.key;
          return (
            <TouchableOpacity
              key={cat.key}
              onPress={() => setCategory(cat.key)}
              style={{ width: 62, alignItems: "center" }}
            >
              <Image
                source={cat.icon}
                style={{ width: 32, height: 32, backgroundColor: "transparent" }}
                resizeMode="contain"
              />
              <Text
                numberOfLines={2}
                style={{
                  color: active ? "#C8C8CE" : LUMA.textDim,
                  fontSize: 11,
                  fontFamily: FONT.headingSemi,
                  textAlign: "center",
                  marginTop: 5,
                  lineHeight: 14,
                  minHeight: 28,
                }}
              >
                {cat.label}
              </Text>
              {active ? (
                <View
                  style={{
                    marginTop: 6,
                    width: 32,
                    height: 2,
                    borderRadius: 1,
                    backgroundColor: "#fff",
                  }}
                />
              ) : (
                <View style={{ marginTop: 6, height: 2 }} />
              )}
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View
        style={{
          height: 1,
          backgroundColor: "rgba(255,255,255,0.08)",
          marginTop: 4,
          marginBottom: 14,
        }}
      />

      {loading ? (
        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
          <ExploreSkeleton />
        </ScrollView>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(ev) => ev._id || `${ev.title}-${ev.date}`}
          renderItem={({ item }) => {
            const ownerId =
              typeof item?.createdBy === "object"
                ? item.createdBy?._id || item.createdBy?.id || item.createdBy?.userId
                : item?.createdBy;
            const isOwner =
              !!currentUserId && !!ownerId && String(ownerId) === String(currentUserId);
            return (
              <ExploreEventCard
                ev={item}
                userProfiles={userProfiles}
                saved={!!savedEventIds[String(item._id)]}
                isOwner={isOwner}
                onOpen={onOpenEvent}
                onShare={onShareEvent}
                onToggleSave={onToggleSave}
                onEdit={onEditEvent}
                onDelete={onDeleteEvent}
              />
            );
          }}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 88, paddingTop: 4 }}
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={!!refreshing}
                onRefresh={onRefresh}
                tintColor={LUMA.accent}
                colors={[LUMA.accent]}
              />
            ) : undefined
          }
          ListEmptyComponent={
            <View style={{ alignItems: "center", paddingVertical: 40, paddingHorizontal: 32 }}>
              <Image
                source={EMPTY_EVENTS_ICON}
                style={{ width: 140, height: 140, backgroundColor: "transparent" }}
                resizeMode="contain"
              />
              <Text
                style={{
                  color: LUMA.text,
                  fontSize: 16,
                  fontFamily: FONT.heading,
                  marginTop: 14,
                  textAlign: "center",
                  letterSpacing: 0.3,
                }}
              >
                No events found
              </Text>
              <Text
                style={{
                  color: LUMA.textDim,
                  fontSize: 13,
                  fontFamily: FONT.body,
                  marginTop: 8,
                  textAlign: "center",
                  lineHeight: 19,
                  maxWidth: 260,
                }}
              >
                Try another filter or search — fresh events show up here.
              </Text>
            </View>
          }
        />
      )}

      {/* See map FAB */}
      {!mapOpen ? (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            setMapOpen(true);
            onSeeMap?.();
          }}
          style={{
            position: "absolute",
            alignSelf: "center",
            bottom: 18,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            backgroundColor: LUMA.accent,
            paddingHorizontal: 20,
            paddingVertical: 12,
            borderRadius: 999,
            shadowColor: "#000",
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.35,
            shadowRadius: 10,
            elevation: 8,
          }}
        >
          <Ionicons name="map" size={16} color="#fff" />
          <Text style={{ color: "#fff", fontSize: 13, fontFamily: FONT.sideBold }}>See map</Text>
        </TouchableOpacity>
      ) : null}

      <EventsSearchOverlay
        visible={searchOpen}
        onClose={() => setSearchOpen(false)}
        initialQuery={searchInput}
        locationLabel={locationFilter || locationLabel}
        recentSearches={recentSearches}
        onSubmit={({ query, location, tab }) => {
          onSearchChange?.(query || "");
          setLocationFilter(location || "");
          if (query) pushRecent({ query, tab });
          setSearchOpen(false);
        }}
        onBrowseGroups={() => {
          setSearchOpen(false);
          if (onBrowseGroups) onBrowseGroups();
          else setCategory("groups");
        }}
        onRemoveRecent={(item) => {
          const label = typeof item === "string" ? item : item?.query;
          persistRecent(
            recentSearches.filter((r) => {
              const q = typeof r === "string" ? r : r?.query;
              return q !== label;
            }),
          );
        }}
        onClearRecent={() => persistRecent([])}
      />

      <EventsFiltersSheet
        visible={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        value={advancedFilters}
        onApply={(next) => {
          setAdvancedFilters(next);
          // Map date chip into the top time-filter row when possible
          const dateKey = next?.date;
          if (dateKey === "today" || dateKey === "tomorrow" || dateKey === "weekend" || dateKey === "upcoming") {
            setTimeFilter(dateKey);
          } else if (dateKey === "starting_soon" || dateKey === "next_week" || dateKey === "next_weekend") {
            setTimeFilter("upcoming");
          }
        }}
      />

      <EventsMapView
        visible={mapOpen}
        events={filtered}
        userProfiles={userProfiles}
        savedEventIds={savedEventIds}
        userLocation={userLocation}
        timeFilter={timeFilter}
        onTimeFilterChange={setTimeFilter}
        searchInput={searchInput}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenFilters={() => setFiltersOpen(true)}
        onClose={() => setMapOpen(false)}
        onOpenEvent={onOpenEvent}
        onShareEvent={onShareEvent}
        onToggleSave={onToggleSave}
        onSearchArea={(region) => onSearchMapArea?.(region)}
      />
    </View>
  );
}
