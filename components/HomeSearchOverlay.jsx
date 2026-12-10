import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { logoRequireMap } from "@/app/team/tabs/helpers";
import { CREATE_TEAM_SPORT_ICONS } from "@/constants/sports";
import { fonts } from "@/constants/typography";
import { fetchLiveVenues, playImageUrl } from "@/components/courts/courtsApi";
import { presentLiveVenue } from "@/components/courts/playVenue";
import { getTeamsAPI } from "@/services/TeamApi";
import { getUserInvitationsAPI } from "@/services/PlayerApi";
import { useBackendAuth } from "@/context/BackendAuthContext";

const FONT = {
  side: fonts.semiBold,
  sideBold: fonts.bold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
};

const SURFACE = "#1C1C1F";
const INPUT_BG = "#2A2A2E";
const ACCENT = "#9AEA62";
const SCREEN_H = Dimensions.get("window").height;
const CARD_H = Math.round(SCREEN_H * 0.62);
const THUMB = 48;
const defaultSportIcon = CREATE_TEAM_SPORT_ICONS.Football;
const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);

function resolveTeamLogo(teamLogo) {
  if (!teamLogo || typeof teamLogo !== "string") return null;
  const mapped = logoRequireMap[teamLogo];
  if (mapped) return mapped;
  if (/^https?:\/\//i.test(teamLogo)) return { uri: teamLogo };
  return null;
}

function venueThumb(venue) {
  const raw = venue.hero?.[0] || venue.gallery?.[0];
  if (typeof raw === "string") {
    const uri = playImageUrl(raw, "thumb");
    return uri ? { uri } : null;
  }
  if (venue.image?.uri) return { uri: playImageUrl(venue.image.uri, "thumb") || venue.image.uri };
  if (typeof venue.image === "number") return venue.image;
  return null;
}

function mapJoinedTeams(invitations) {
  return (invitations || [])
    .filter(
      (inv) =>
        inv.isAccepted &&
        inv.teamId &&
        inv.isActive !== false &&
        !inv.isRemoved &&
        !inv.teamDeleted,
    )
    .map((inv) => ({
      _id: inv.teamId,
      teamName: inv.teamName || "Joined Team",
      sport: inv.sport || "",
      teamType: inv.playerRoleTitle || inv.playerRole || "Member",
      location: inv.location || "",
      teamlogo: inv.teamLogo || null,
      joinedViaInvitation: true,
    }));
}

/**
 * Events-style search overlay — live Teams / Courts results with images.
 */
export default function HomeSearchOverlay({
  visible,
  onClose,
  initialQuery = "",
  onSubmit,
  onSelectTeam,
  onSelectCourt,
  onBrowseTeams,
  onBrowseCourts,
  recentSearches = [],
  onRemoveRecent,
}) {
  const insets = useSafeAreaInsets();
  const { isSignedIn } = useBackendAuth();
  const inputRef = useRef(null);
  const [tab, setTab] = useState("teams");
  const [query, setQuery] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery);
  const [teams, setTeams] = useState([]);
  const [venues, setVenues] = useState([]);
  const [loadingTeams, setLoadingTeams] = useState(false);
  const [loadingCourts, setLoadingCourts] = useState(false);
  const [teamsLoaded, setTeamsLoaded] = useState(false);
  const [courtsLoaded, setCourtsLoaded] = useState(false);
  const [mounted, setMounted] = useState(false);
  const enter = useRef(new Animated.Value(0)).current;
  const openingRef = useRef(false);

  // Mount first, then animate after layout — animating while unmounted looked like a pop-in
  useEffect(() => {
    if (visible) {
      openingRef.current = true;
      enter.setValue(0);
      setMounted(true);
      return;
    }
    openingRef.current = false;
    Animated.timing(enter, {
      toValue: 0,
      duration: 280,
      easing: Easing.bezier(0.4, 0, 1, 1),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setMounted(false);
    });
  }, [visible, enter]);

  useLayoutEffect(() => {
    if (!mounted || !visible || !openingRef.current) return;
    openingRef.current = false;
    enter.setValue(0);
    const frame = requestAnimationFrame(() => {
      Animated.timing(enter, {
        toValue: 1,
        duration: 480,
        easing: EASE_OUT,
        useNativeDriver: true,
      }).start();
    });
    return () => cancelAnimationFrame(frame);
  }, [mounted, visible, enter]);

  useEffect(() => {
    if (visible) {
      setQuery(initialQuery || "");
      setDebounced(initialQuery || "");
      const t = setTimeout(() => inputRef.current?.focus?.(), 380);
      return () => clearTimeout(t);
    }
  }, [visible, initialQuery]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(String(query || "").trim()), 280);
    return () => clearTimeout(t);
  }, [query]);

  const loadTeams = useCallback(async () => {
    if (!isSignedIn) {
      setTeams([]);
      setTeamsLoaded(true);
      return;
    }
    setLoadingTeams(true);
    try {
      const [ownedRes, invRes] = await Promise.all([
        getTeamsAPI({ page: 1, limit: 50 }),
        getUserInvitationsAPI().catch(() => ({ data: [] })),
      ]);
      const owned = ownedRes?.data || ownedRes?.teams || [];
      const joined = mapJoinedTeams(invRes?.data || []);
      const byId = new Map();
      [...owned, ...joined].forEach((t) => {
        const id = String(t._id || t.id || "");
        if (id && !byId.has(id)) byId.set(id, t);
      });
      setTeams([...byId.values()]);
    } catch {
      setTeams([]);
    } finally {
      setLoadingTeams(false);
      setTeamsLoaded(true);
    }
  }, [isSignedIn]);

  const loadCourts = useCallback(async () => {
    setLoadingCourts(true);
    try {
      const data = await fetchLiveVenues();
      setVenues((data?.venues || []).map(presentLiveVenue));
    } catch {
      setVenues([]);
    } finally {
      setLoadingCourts(false);
      setCourtsLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    if (tab === "teams" && !teamsLoaded && !loadingTeams) loadTeams();
    if (tab === "courts" && !courtsLoaded && !loadingCourts) loadCourts();
  }, [
    visible,
    tab,
    teamsLoaded,
    courtsLoaded,
    loadingTeams,
    loadingCourts,
    loadTeams,
    loadCourts,
  ]);

  const filteredTeams = useMemo(() => {
    const q = debounced.toLowerCase();
    if (!q) return teams;
    return teams.filter((t) => {
      const hay = [t.teamName, t.sport, t.location, t.teamType, t.season]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [teams, debounced]);

  const filteredVenues = useMemo(() => {
    const q = debounced.toLowerCase();
    if (!q) return venues.slice(0, 12);
    return venues.filter((v) => {
      const hay = `${v.name || ""} ${v.area || ""} ${v.address || ""} ${v.city || ""} ${(v.sports || []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [venues, debounced]);

  const submit = () => {
    onSubmit?.({
      tab,
      query: String(query || "").trim(),
    });
  };

  const filteredRecent = (recentSearches || []).filter((item) => {
    if (!item) return false;
    if (typeof item === "string") return true;
    return !item.tab || item.tab === tab;
  });

  const showResults =
    tab === "teams"
      ? loadingTeams || teamsLoaded
      : loadingCourts || courtsLoaded;
  const isLoading = tab === "teams" ? loadingTeams : loadingCourts;
  const results = tab === "teams" ? filteredTeams : filteredVenues;
  const hasQuery = debounced.length > 0;

  const scrimOpacity = enter.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 1],
  });
  const sheetY = enter.interpolate({
    inputRange: [0, 1],
    outputRange: [-120, 0],
  });
  const sheetOpacity = enter.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: [0, 1, 1],
  });

  if (!mounted) return null;

  return (
    <Modal
      visible={mounted}
      animationType="none"
      transparent
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={{ flex: 1 }}>
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFillObject,
            { backgroundColor: "rgba(0,0,0,0.72)", opacity: scrimOpacity },
          ]}
        />
        <Pressable style={{ flex: 1 }} onPress={onClose}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          pointerEvents="box-none"
        >
          <Animated.View
            style={{
              opacity: sheetOpacity,
              transform: [{ translateY: sheetY }],
            }}
          >
          <Pressable
            onPress={(e) => e.stopPropagation?.()}
            style={{
              paddingTop: Math.max(insets.top, 10),
              paddingHorizontal: 16,
              paddingBottom: 10,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <TouchableOpacity
              onPress={onClose}
              hitSlop={12}
              style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
            >
              <Ionicons name="close" size={26} color="#B0B0B8" />
            </TouchableOpacity>

            <View style={{ flex: 1, flexDirection: "row", justifyContent: "center", gap: 28 }}>
              {["teams", "courts"].map((key) => {
                const active = tab === key;
                const label = key === "teams" ? "Teams" : "Courts";
                return (
                  <TouchableOpacity
                    key={key}
                    onPress={() => setTab(key)}
                    style={{ alignItems: "center", paddingBottom: 6 }}
                  >
                    <Text
                      style={{
                        color: active ? ACCENT : "#9A9AA0",
                        fontSize: 16,
                        fontFamily: active ? FONT.sideBold : FONT.side,
                      }}
                    >
                      {label}
                    </Text>
                    <View
                      style={{
                        marginTop: 6,
                        height: 2,
                        width: active ? 36 : 0,
                        borderRadius: 1,
                        backgroundColor: ACCENT,
                      }}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              onPress={submit}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: "#F2F2F3",
                alignItems: "center",
                justifyContent: "center",
              }}
              accessibilityLabel="Search"
            >
              <Ionicons name="search" size={18} color="#111" />
            </TouchableOpacity>
          </Pressable>

          <Pressable
            onPress={(e) => e.stopPropagation?.()}
            style={{
              height: CARD_H,
              marginHorizontal: 12,
              marginTop: 4,
              backgroundColor: SURFACE,
              borderRadius: 28,
              paddingTop: 16,
              paddingBottom: 8,
              overflow: "hidden",
            }}
          >
            <View style={{ paddingHorizontal: 14 }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  backgroundColor: INPUT_BG,
                  borderRadius: 999,
                  paddingHorizontal: 14,
                  height: 48,
                }}
              >
                <Ionicons
                  name={tab === "teams" ? "people-outline" : "football-outline"}
                  size={18}
                  color="#9A9AA0"
                />
                <TextInput
                  ref={inputRef}
                  value={query}
                  onChangeText={setQuery}
                  placeholder={
                    tab === "teams" ? "Search your teams..." : "Search courts & venues..."
                  }
                  placeholderTextColor="#7A7A82"
                  returnKeyType="search"
                  onSubmitEditing={submit}
                  style={{
                    flex: 1,
                    marginLeft: 10,
                    color: "#fff",
                    fontSize: 15,
                    fontFamily: FONT.body,
                    paddingVertical: 0,
                  }}
                />
                {!!query && (
                  <TouchableOpacity onPress={() => setQuery("")} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color="#7A7A82" />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            <ScrollView
              style={{ flex: 1, marginTop: 8 }}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 16 }}
            >
              {!hasQuery && filteredRecent.length > 0 ? (
                <>
                  <Text
                    style={{
                      color: "#7A7A82",
                      fontSize: 11,
                      fontFamily: FONT.sideBold,
                      letterSpacing: 0.8,
                      paddingHorizontal: 12,
                      paddingTop: 6,
                      paddingBottom: 4,
                    }}
                  >
                    RECENT
                  </Text>
                  {filteredRecent.map((item, idx) => {
                    const label =
                      typeof item === "string" ? item : item?.query || item?.label || "";
                    if (!label) return null;
                    return (
                      <Pressable
                        key={`recent-${label}-${idx}`}
                        onPress={() => setQuery(label)}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          paddingHorizontal: 12,
                          paddingVertical: 12,
                        }}
                      >
                        <Ionicons name="time-outline" size={18} color="#9A9AA0" />
                        <Text
                          style={{
                            flex: 1,
                            marginLeft: 12,
                            color: "#fff",
                            fontSize: 14,
                            fontFamily: FONT.body,
                          }}
                          numberOfLines={1}
                        >
                          {label}
                        </Text>
                        <TouchableOpacity onPress={() => onRemoveRecent?.(item)} hitSlop={10}>
                          <Ionicons name="close" size={18} color="#7A7A82" />
                        </TouchableOpacity>
                      </Pressable>
                    );
                  })}
                </>
              ) : null}

              {showResults ? (
                <>
                  <Text
                    style={{
                      color: "#7A7A82",
                      fontSize: 11,
                      fontFamily: FONT.sideBold,
                      letterSpacing: 0.8,
                      paddingHorizontal: 12,
                      paddingTop: hasQuery || filteredRecent.length === 0 ? 6 : 10,
                      paddingBottom: 4,
                    }}
                  >
                    {tab === "teams"
                      ? hasQuery
                        ? "TEAMS"
                        : "YOUR TEAMS"
                      : hasQuery
                        ? "COURTS"
                        : "VENUES"}
                  </Text>

                  {isLoading ? (
                    <View style={{ paddingVertical: 28, alignItems: "center" }}>
                      <ActivityIndicator color={ACCENT} />
                    </View>
                  ) : results.length === 0 ? (
                    <Text
                      style={{
                        color: "#7A7A82",
                        fontSize: 13,
                        fontFamily: FONT.body,
                        paddingHorizontal: 12,
                        paddingVertical: 18,
                      }}
                    >
                      {tab === "teams"
                        ? hasQuery
                          ? `No teams match “${debounced}”`
                          : isSignedIn
                            ? "No teams yet — create one to get started."
                            : "Sign in to see your teams."
                        : hasQuery
                          ? `No courts match “${debounced}”`
                          : "No venues available right now."}
                    </Text>
                  ) : tab === "teams" ? (
                    results.map((team) => {
                      const id = String(team._id || team.id || "");
                      const logo = resolveTeamLogo(team.teamlogo || team.teamLogo);
                      const sportIcon =
                        CREATE_TEAM_SPORT_ICONS[team.sport] || defaultSportIcon;
                      const meta = [team.sport, team.teamType, team.location]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <Pressable
                          key={id || team.teamName}
                          onPress={() => onSelectTeam?.(team)}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            paddingHorizontal: 10,
                            paddingVertical: 10,
                            gap: 12,
                          }}
                        >
                          <View
                            style={{
                              width: THUMB,
                              height: THUMB,
                              borderRadius: 14,
                              backgroundColor: "#111114",
                              overflow: "hidden",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <Image
                              source={logo || sportIcon}
                              style={{
                                width: logo ? THUMB : 28,
                                height: logo ? THUMB : 28,
                              }}
                              resizeMode={logo ? "cover" : "contain"}
                            />
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text
                              style={{
                                color: "#fff",
                                fontSize: 15,
                                fontFamily: FONT.sideBold,
                              }}
                              numberOfLines={1}
                            >
                              {team.teamName || "Team"}
                            </Text>
                            {meta ? (
                              <Text
                                style={{
                                  color: "#9A9AA0",
                                  fontSize: 12,
                                  fontFamily: FONT.body,
                                  marginTop: 2,
                                }}
                                numberOfLines={1}
                              >
                                {meta}
                              </Text>
                            ) : null}
                          </View>
                          <Ionicons name="chevron-forward" size={16} color="#5A5A62" />
                        </Pressable>
                      );
                    })
                  ) : (
                    results.map((venue) => {
                      const thumb = venueThumb(venue);
                      const place = [venue.area, venue.city || venue.distance]
                        .filter(Boolean)
                        .join(" · ");
                      const sports = (venue.sports || []).slice(0, 2).join(" · ");
                      return (
                        <Pressable
                          key={String(venue.id || venue.name)}
                          onPress={() => onSelectCourt?.(venue)}
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            paddingHorizontal: 10,
                            paddingVertical: 10,
                            gap: 12,
                          }}
                        >
                          <View
                            style={{
                              width: THUMB,
                              height: THUMB,
                              borderRadius: 14,
                              backgroundColor: "#111114",
                              overflow: "hidden",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            {thumb ? (
                              <Image
                                source={thumb}
                                style={{ width: THUMB, height: THUMB }}
                                resizeMode="cover"
                              />
                            ) : (
                              <Ionicons name="football-outline" size={22} color="#9A9AA0" />
                            )}
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text
                              style={{
                                color: "#fff",
                                fontSize: 15,
                                fontFamily: FONT.sideBold,
                              }}
                              numberOfLines={1}
                            >
                              {venue.name || "Venue"}
                            </Text>
                            {place ? (
                              <Text
                                style={{
                                  color: "#9A9AA0",
                                  fontSize: 12,
                                  fontFamily: FONT.body,
                                  marginTop: 2,
                                }}
                                numberOfLines={1}
                              >
                                {place}
                              </Text>
                            ) : null}
                            {sports ? (
                              <Text
                                style={{
                                  color: "#6B6B72",
                                  fontSize: 11,
                                  fontFamily: FONT.bodyMedium,
                                  marginTop: 2,
                                }}
                                numberOfLines={1}
                              >
                                {sports}
                                {venue.rating ? ` · ${venue.rating}` : ""}
                              </Text>
                            ) : null}
                          </View>
                          <Ionicons name="chevron-forward" size={16} color="#5A5A62" />
                        </Pressable>
                      );
                    })
                  )}
                </>
              ) : null}
            </ScrollView>
          </Pressable>

          <Pressable onPress={(e) => e.stopPropagation?.()}>
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => {
                if (tab === "teams") onBrowseTeams?.();
                else onBrowseCourts?.();
              }}
              style={{
                marginHorizontal: 12,
                marginTop: 12,
                backgroundColor: SURFACE,
                borderRadius: 999,
                height: 52,
                paddingHorizontal: 16,
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <Ionicons
                name={tab === "teams" ? "people" : "football"}
                size={20}
                color={ACCENT}
              />
              <Text
                style={{
                  flex: 1,
                  marginLeft: 12,
                  color: "#fff",
                  fontSize: 15,
                  fontFamily: FONT.sideBold,
                }}
              >
                {tab === "teams" ? "Browse all teams" : "Browse courts"}
              </Text>
              <Ionicons name="chevron-forward" size={18} color="#9A9AA0" />
            </TouchableOpacity>
          </Pressable>
          </Animated.View>
        </KeyboardAvoidingView>
      </Pressable>
      </View>
    </Modal>
  );
}
