import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useMemo } from "react";
import {
  Dimensions,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts } from "@/constants/typography";
import { HomeSkeleton } from "@/components/events/EventsSkeleton";

/** Oswald for main headings; Manrope pairs cleanly for side/section labels. */
const FONT = {
  heading: fonts.oswaldBold,
  headingSemi: fonts.oswaldSemiBold,
  side: fonts.semiBold,
  sideBold: fonts.bold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
};

const SCREEN_W = Dimensions.get("window").width;
const H_PAD = 16;
const GRID_GAP = 10;
const GROUP_CARD_W = (SCREEN_W - H_PAD * 2 - GRID_GAP) / 2;
const GROUP_CARD_H = Math.round(GROUP_CARD_W * 0.92);

export const LUMA = {
  // ~90% black / 10% gray charcoal (less harsh than pure #000)
  bg: "#121214",
  surface: "#1A1A1D",
  surfaceAlt: "#222226",
  chipIdle: "#222226",
  border: "#2E2E33",
  accent: "#7C5CFF",
  accentSoft: "rgba(124, 92, 255, 0.22)",
  text: "#FFFFFF",
  textDim: "#9A9AA0",
  textFaint: "#6B6B72",
  ctaGrad: ["#2A1B5E", "#1A1040"],
  avatarFallback: "#F97316",
  heart: "#FF4D6D",
};

const AVATAR_COLORS = ["#7C5CFF", "#0369A1", "#B45309", "#065F46", "#BE185D"];

export const EVENT_FILTERS = [
  { key: "groups", label: "Your groups" },
  { key: "going", label: "Going" },
  { key: "saved", label: "Saved" },
  { key: "past", label: "Past" },
];

export const HOME_TABS = [
  { key: "home", label: "Home", icon: "home", iconOutline: "home-outline" },
  { key: "explore", label: "Explore", icon: "search", iconOutline: "search-outline" },
  { key: "notifications", label: "Notifications", icon: "notifications", iconOutline: "notifications-outline" },
  { key: "messages", label: "Messages", icon: "chatbubble-ellipses", iconOutline: "chatbubble-ellipses-outline" },
];

const EMPTY_BINOCULARS = require("@/assets/images/events/empty-binoculars.png");
const HOME_TITLE_ICON = require("@/assets/images/events/home-title-icon.png");

const getHostName = (ev) => {
  const createdBy = ev?.createdBy;
  if (!createdBy) return "Host";
  if (typeof createdBy === "object") {
    return (
      createdBy.username ||
      createdBy.name ||
      createdBy.fullname ||
      createdBy.email ||
      "Host"
    );
  }
  return "Host";
};

const getHostKey = (ev) => {
  const createdBy = ev?.createdBy;
  if (!createdBy) return `event:${ev?._id || ev?.title || "unknown"}`;
  if (typeof createdBy === "object") {
    return String(createdBy._id || createdBy.id || createdBy.userId || getHostName(ev));
  }
  return String(createdBy);
};

export const formatLumaDay = (dateValue) => {
  if (!dateValue) return "";
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
};

export const formatLumaTime = (dateValue, time) => {
  const day = formatLumaDay(dateValue);
  if (!day) return "";
  if (!time) return day;

  const [hhRaw, mmRaw] = String(time).split(":");
  let hh = Number(hhRaw);
  const mm = Number(mmRaw);
  if (!Number.isFinite(hh)) return day;

  const ampm = hh >= 12 ? "pm" : "am";
  hh = hh % 12 || 12;
  const mins = Number.isFinite(mm) ? String(mm).padStart(2, "0") : "00";

  let tz = "";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZoneName: "shortOffset",
    }).formatToParts(new Date());
    tz = parts.find((p) => p.type === "timeZoneName")?.value || "";
  } catch {
    tz = "";
  }

  return `${day} • ${hh}:${mins} ${ampm}${tz ? ` ${tz}` : ""}`;
};

export const buildGroupsFromEvents = (events = []) => {
  const map = new Map();
  for (const ev of events) {
    const name = getHostName(ev);
    // Skip unnamed / placeholder hosts ("Host") — those look like fake groups
    if (!name || name === "Host") continue;

    const key = getHostKey(ev);
    if (!key || key.startsWith("event:")) continue;

    if (map.has(key)) {
      const existing = map.get(key);
      if (!existing.cover) {
        existing.cover = ev?.photos?.[0]?.url || ev?.recap?.coverPhotoUrl || null;
      }
      existing.count += 1;
      continue;
    }
    map.set(key, {
      id: key,
      name,
      cover: ev?.photos?.[0]?.url || ev?.recap?.coverPhotoUrl || null,
      category: ev?.category || "other",
      count: 1,
      color: AVATAR_COLORS[map.size % AVATAR_COLORS.length],
    });
  }
  return [...map.values()];
};

export const groupEventsByDay = (events = []) => {
  const sections = [];
  const index = new Map();
  for (const ev of events) {
    const key = formatLumaDay(ev?.date) || "Upcoming";
    if (!index.has(key)) {
      index.set(key, sections.length);
      sections.push({ title: key, data: [] });
    }
    sections[index.get(key)].data.push(ev);
  }
  return sections;
};


const AvatarStack = ({ participants = [], userProfiles = {}, count }) => {
  const shown = (participants || []).slice(0, 3);
  const labelCount = Number(count) || participants.length || 0;

  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {shown.map((p, i) => {
          const profile = userProfiles?.[p.userId];
          const uri = profile?.profilePicture;
          const initials = String(p.name || profile?.username || "?").slice(0, 1).toUpperCase();
          const style = {
            width: 22,
            height: 22,
            borderRadius: 11,
            borderWidth: 1.5,
            borderColor: LUMA.bg,
            marginLeft: i === 0 ? 0 : -8,
            zIndex: 10 - i,
            backgroundColor: AVATAR_COLORS[i % AVATAR_COLORS.length],
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          };
          if (uri) {
            return <Image key={p.userId || i} source={{ uri }} style={style} />;
          }
          return (
            <View key={p.userId || i} style={style}>
              <Text style={{ color: "#fff", fontSize: 10, fontWeight: "700" }}>{initials}</Text>
            </View>
          );
        })}
      </View>
      {labelCount > 0 ? (
        <Text style={{ color: LUMA.textDim, fontSize: 11, fontWeight: "500", marginLeft: 8 }}>
          {labelCount} going
        </Text>
      ) : null}
    </View>
  );
};

const GroupCard = ({ group, onPress }) => (
  <TouchableOpacity
    activeOpacity={0.88}
    onPress={onPress}
    style={{
      width: GROUP_CARD_W,
      height: GROUP_CARD_H,
      borderRadius: 18,
      overflow: "hidden",
      backgroundColor: group.more ? LUMA.surfaceAlt : group.color || LUMA.surfaceAlt,
    }}
  >
    {group.cover ? (
      <Image source={{ uri: group.cover }} style={{ ...StyleFill }} resizeMode="cover" />
    ) : group.more ? (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name="ellipsis-horizontal" size={28} color={LUMA.textDim} />
      </View>
    ) : (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: group.color }}>
        <Ionicons name="people" size={34} color="rgba(255,255,255,0.85)" />
      </View>
    )}
    <LinearGradient
      colors={["transparent", "rgba(0,0,0,0.75)"]}
      style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "55%" }}
    />
    <Text
      numberOfLines={2}
      style={{
        position: "absolute",
        left: 12,
        right: 12,
        bottom: 12,
        color: "#fff",
        fontSize: 12,
        fontFamily: FONT.sideBold,
        lineHeight: 16,
      }}
    >
      {group.name}
    </Text>
  </TouchableOpacity>
);

const StyleFill = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 };

const StartGroupBanner = ({ onPress }) => (
  <TouchableOpacity
    activeOpacity={0.88}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel="Start a new group. Organize your own events."
    style={{
      marginTop: 14,
      marginHorizontal: H_PAD,
      borderRadius: 20,
      overflow: "hidden",
    }}
  >
    <LinearGradient
      colors={["#2A2F48", "#23263A", "#1E2235"]}
      locations={[0, 0.45, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingVertical: 16,
        paddingLeft: 18,
        paddingRight: 14,
        minHeight: 76,
      }}
    >
      <Ionicons
        name="people"
        size={24}
        color="#C9B8FF"
        style={{ marginRight: 12 }}
      />
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text
          style={{
            color: "#FFFFFF",
            fontSize: 14,
            fontFamily: FONT.sideBold,
            letterSpacing: -0.2,
          }}
        >
          Start a new group
        </Text>
        <Text
          style={{
            color: "#9B9BB0",
            fontSize: 12,
            fontFamily: FONT.bodyMedium,
            marginTop: 2,
          }}
        >
          Organize your own events
        </Text>
      </View>
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 19,
          backgroundColor: "#171A28",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
      </View>
    </LinearGradient>
  </TouchableOpacity>
);

const GroupsEmptyCard = ({ onDiscover }) => (
  <View
    style={{
      marginHorizontal: H_PAD,
      marginTop: 12,
      borderRadius: 16,
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: "#3A3A40",
      backgroundColor: "#161618",
      paddingHorizontal: 20,
      paddingVertical: 22,
    }}
  >
    <Text
      style={{
        color: LUMA.textDim,
        fontSize: 13,
        lineHeight: 19,
        fontWeight: "500",
      }}
    >
      You haven't joined any groups yet. Ready to find your people?
    </Text>
    <TouchableOpacity onPress={onDiscover} hitSlop={8} style={{ marginTop: 8, alignSelf: "flex-start" }}>
      <Text style={{ color: LUMA.accent, fontSize: 13, fontWeight: "700" }}>Discover groups</Text>
    </TouchableOpacity>
  </View>
);

const RemoveAdsRow = () => (
  <View style={{ alignItems: "center", marginTop: 22, marginBottom: 6 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Ionicons name="information-circle-outline" size={15} color={LUMA.textDim} />
      <Text style={{ color: LUMA.textDim, fontSize: 11, fontWeight: "500" }}>Remove ads</Text>
    </View>
  </View>
);

const EventsEmptyState = ({ onDiscover }) => (
  <View style={{ alignItems: "center", paddingHorizontal: 28, paddingTop: 28, paddingBottom: 20 }}>
    <View style={{ width: 220, height: 180, alignItems: "center", justifyContent: "center", backgroundColor: "transparent" }}>
      <Image
        source={EMPTY_BINOCULARS}
        style={{ width: 220, height: 180, backgroundColor: "transparent" }}
        resizeMode="contain"
      />
    </View>
    <Text
      style={{
        color: LUMA.text,
        fontSize: 18,
        fontFamily: FONT.heading,
        textAlign: "center",
        marginTop: 6,
        letterSpacing: 0.3,
      }}
    >
      No plans yet? Let's fix that!
    </Text>
    <Text
      style={{
        color: LUMA.textDim,
        fontSize: 13,
        lineHeight: 19,
        textAlign: "center",
        marginTop: 8,
        maxWidth: 280,
        fontFamily: FONT.body,
      }}
    >
      Explore fresh events and find something exciting to join.
    </Text>
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={onDiscover}
      style={{
        marginTop: 18,
        backgroundColor: "#F2F2F3",
        paddingHorizontal: 22,
        paddingVertical: 11,
        borderRadius: 999,
        minWidth: 160,
        alignItems: "center",
      }}
    >
      <Text style={{ color: "#111111", fontSize: 13, fontWeight: "700" }}>Discover events</Text>
    </TouchableOpacity>
  </View>
);

export const LumaEventRow = ({
  ev,
  userProfiles,
  saved,
  onOpen,
  onShare,
  onToggleSave,
}) => {
  const thumb = ev?.photos?.[0]?.url || ev?.recap?.coverPhotoUrl || null;
  const count =
    Number(ev?.participantCount ?? (Array.isArray(ev?.participants) ? ev.participants.length : 0)) || 0;

  return (
    <Pressable
      onPress={() => onOpen?.(ev)}
      style={{
        paddingHorizontal: H_PAD,
        paddingVertical: 14,
        borderBottomWidth: 1,
        borderBottomColor: "rgba(255,255,255,0.06)",
      }}
    >
      <View style={{ flexDirection: "row" }}>
        <View style={{ flex: 1, paddingRight: 14 }}>
          <Text
            style={{
              color: LUMA.text,
              fontSize: 15,
              fontFamily: FONT.sideBold,
              lineHeight: 20,
            }}
            numberOfLines={2}
          >
            {ev.title}
          </Text>
          <Text
            style={{ color: LUMA.textDim, fontSize: 12, marginTop: 4, fontFamily: FONT.body }}
            numberOfLines={1}
          >
            {formatLumaTime(ev.date, ev.time)}
          </Text>
          <Text
            style={{ color: LUMA.textFaint, fontSize: 12, marginTop: 2, fontFamily: FONT.bodyMedium }}
            numberOfLines={1}
          >
            {getHostName(ev)}
          </Text>
        </View>

        <View style={{ width: 92, alignItems: "flex-end" }}>
          {thumb ? (
            <Image
              source={{ uri: thumb }}
              style={{ width: 88, height: 64, borderRadius: 12, backgroundColor: LUMA.surfaceAlt }}
              resizeMode="cover"
            />
          ) : (
            <View
              style={{
                width: 88,
                height: 64,
                borderRadius: 12,
                backgroundColor: LUMA.surfaceAlt,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="calendar" size={22} color={LUMA.textFaint} />
            </View>
          )}
        </View>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginTop: 12,
        }}
      >
        <AvatarStack participants={ev.participants} userProfiles={userProfiles} count={count} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <TouchableOpacity onPress={() => onShare?.(ev)} hitSlop={10}>
            <Ionicons name="share-outline" size={20} color={LUMA.textDim} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => onToggleSave?.(ev)} hitSlop={10}>
            <Ionicons
              name={saved ? "heart" : "heart-outline"}
              size={20}
              color={saved ? LUMA.heart : LUMA.textDim}
            />
          </TouchableOpacity>
        </View>
      </View>
    </Pressable>
  );
};

export const EventsBottomNav = ({ active, onChange, bottomInset = 0 }) => (
  <View
    style={{
      borderTopWidth: 1,
      borderTopColor: "rgba(255,255,255,0.08)",
      backgroundColor: LUMA.bg,
      paddingBottom: Math.max(bottomInset, 8),
      paddingTop: 8,
      flexDirection: "row",
    }}
  >
    {HOME_TABS.map((tab) => {
      const isActive = active === tab.key;
      return (
        <TouchableOpacity
          key={tab.key}
          onPress={() => onChange?.(tab.key)}
          style={{ flex: 1, alignItems: "center", paddingVertical: 4 }}
          accessibilityRole="button"
          accessibilityLabel={tab.label}
        >
          <Ionicons
            name={isActive ? tab.icon : tab.iconOutline}
            size={22}
            color={isActive ? LUMA.accent : LUMA.textFaint}
          />
          <Text
            style={{
              marginTop: 3,
              fontSize: 10,
              fontWeight: isActive ? "700" : "500",
              color: isActive ? LUMA.accent : LUMA.textFaint,
            }}
          >
            {tab.label}
          </Text>
        </TouchableOpacity>
      );
    })}
  </View>
);

/**
 * Luma-style Events home: groups grid, CTA, filter chips, dated event rows, bottom nav.
 */
export default function EventsHome({
  userName = "User",
  profilePicture,
  groups = [],
  filter = "groups",
  onFilterChange,
  sections = [],
  userProfiles = {},
  savedEventIds = {},
  loading = false,
  refreshing = false,
  onRefresh,
  onOpenProfile,
  onOpenEvent,
  onShareEvent,
  onToggleSave,
  onStartGroup,
  onOpenGroup,
  onMoreGroups,
  onDiscoverGroups,
  onDiscoverEvents,
  activeTab = "home",
  onTabChange,
  exploreContent = null,
  notificationsContent = null,
  messagesContent = null,
}) {
  const insets = useSafeAreaInsets();
  const initial = String(userName || "U").trim().charAt(0).toUpperCase() || "U";
  const hasGroups = (groups || []).length > 0;
  const hasEvents = (sections || []).some((s) => (s.data || []).length > 0);

  const visibleGroups = useMemo(() => {
    const list = [...(groups || [])].slice(0, 3);
    list.push({ id: "more", name: "More groups", more: true });
    return list;
  }, [groups]);

  const showExplore = activeTab === "explore" && exploreContent;
  const showNotifications = activeTab === "notifications" && notificationsContent;
  const showMessages = activeTab === "messages" && messagesContent;
  const showPane = showExplore || showNotifications || showMessages;

  return (
    <View style={{ flex: 1, backgroundColor: LUMA.bg }}>
      {!showPane ? (
        <View
          style={{
            paddingTop: Math.max(insets.top, 8),
            paddingHorizontal: H_PAD,
            paddingBottom: 8,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text
              style={{
                color: LUMA.text,
                fontSize: 20,
                fontFamily: FONT.heading,
                letterSpacing: 0.4,
                textTransform: "uppercase",
              }}
            >
              Home
            </Text>
            <Image
              source={HOME_TITLE_ICON}
              style={{ width: 22, height: 22, marginLeft: 8, marginTop: 1 }}
              resizeMode="contain"
            />
          </View>
          <TouchableOpacity onPress={onOpenProfile} activeOpacity={0.85}>
            {profilePicture ? (
              <Image
                source={{ uri: profilePicture }}
                style={{ width: 36, height: 36, borderRadius: 18 }}
              />
            ) : (
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: LUMA.avatarFallback,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: "#111", fontWeight: "800", fontSize: 15 }}>{initial}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      ) : showExplore ? (
        <View style={{ height: Math.max(insets.top, 0) }} />
      ) : null}

      {showExplore ? (
        <View style={{ flex: 1 }}>{exploreContent}</View>
      ) : showNotifications ? (
        <View style={{ flex: 1 }}>{notificationsContent}</View>
      ) : showMessages ? (
        <View style={{ flex: 1 }}>{messagesContent}</View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 28 }}
          showsVerticalScrollIndicator={false}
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
        >
          {loading ? (
            <HomeSkeleton />
          ) : (
            <>
              <View
                style={{
                  paddingHorizontal: H_PAD,
                  marginTop: 8,
                  flexDirection: "row",
                  alignItems: "baseline",
                  gap: 8,
                }}
              >
                <Text style={{ color: LUMA.text, fontSize: 14, fontFamily: FONT.sideBold }}>
                  Your groups
                </Text>
                {hasGroups ? (
                  <Text style={{ color: LUMA.textFaint, fontSize: 12, fontFamily: FONT.side }}>
                    {groups.length}
                  </Text>
                ) : null}
              </View>

              {hasGroups ? (
                <>
                  <View
                    style={{
                      paddingHorizontal: H_PAD,
                      marginTop: 12,
                      flexDirection: "row",
                      flexWrap: "wrap",
                      gap: GRID_GAP,
                    }}
                  >
                    {visibleGroups.map((g) => (
                      <GroupCard
                        key={g.id}
                        group={g}
                        onPress={() => {
                          if (g.more) onMoreGroups?.();
                          else if (g.placeholder) onStartGroup?.();
                          else onOpenGroup?.(g);
                        }}
                      />
                    ))}
                  </View>
                  <StartGroupBanner onPress={onStartGroup} />
                </>
              ) : (
                <GroupsEmptyCard onDiscover={onDiscoverGroups || onMoreGroups} />
              )}

              <RemoveAdsRow />

              <Text
                style={{
                  color: LUMA.text,
                  fontSize: 20,
                  fontFamily: FONT.heading,
                  letterSpacing: 0.6,
                  textTransform: "uppercase",
                  marginTop: 16,
                  marginBottom: 10,
                  paddingHorizontal: H_PAD,
                }}
              >
                Events
              </Text>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: H_PAD, gap: 8, paddingBottom: 8 }}
              >
                {EVENT_FILTERS.map((chip) => {
                  const active = filter === chip.key;
                  return (
                    <TouchableOpacity
                      key={chip.key}
                      onPress={() => onFilterChange?.(chip.key)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 999,
                        backgroundColor: active ? LUMA.accent : LUMA.chipIdle,
                      }}
                    >
                      <Text
                        style={{
                          color: active ? "#fff" : LUMA.text,
                          fontSize: 12,
                          fontFamily: active ? FONT.sideBold : FONT.side,
                        }}
                      >
                        {chip.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {!hasEvents ? (
                <EventsEmptyState
                  onDiscover={() => {
                    if (onDiscoverEvents) onDiscoverEvents();
                    else onTabChange?.("explore");
                  }}
                />
              ) : (
                sections.map((section) => (
                  <View key={section.title} style={{ marginTop: 10 }}>
                    <Text
                      style={{
                        color: LUMA.textDim,
                        fontSize: 11,
                        fontFamily: FONT.side,
                        paddingHorizontal: H_PAD,
                        marginBottom: 2,
                      }}
                    >
                      {section.title}
                    </Text>
                    {section.data.map((ev) => (
                      <LumaEventRow
                        key={ev._id || `${ev.title}-${ev.date}`}
                        ev={ev}
                        userProfiles={userProfiles}
                        saved={!!savedEventIds[ev._id]}
                        onOpen={onOpenEvent}
                        onShare={onShareEvent}
                        onToggleSave={onToggleSave}
                      />
                    ))}
                  </View>
                ))
              )}
            </>
          )}
        </ScrollView>
      )}

      <EventsBottomNav active={activeTab} onChange={onTabChange} bottomInset={insets.bottom} />
    </View>
  );
}
