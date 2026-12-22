import { Ionicons } from "@expo/vector-icons";
import { CREATE_TEAM_SPORT_ICONS } from "@/constants/sports";
import { SkeletonTeamList } from "@/components/Skeleton";
import { showToast } from "@/context/ToastContext";
import MarqueeText from "@/components/MarqueeText";
import { useState, useCallback, useEffect, useRef } from "react";
import { saveTeamsList, loadTeamsList, removeTeamFromCache } from "@/lib/teamCache";
import { clearUpcomingCache } from "@/lib/homeUpcomingCache";
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Image as ExpoImage } from "expo-image";
import { Swipeable } from "react-native-gesture-handler";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useAIRefresh } from "@/lib/aiEvents";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { getTeamsAPI, deleteTeamAPI } from "@/services/TeamApi";
import { getUserInvitationsAPI } from "@/services/PlayerApi";
import { fonts } from "@/constants/typography";

const PAGE_LIMIT = 10;
const LIME = "#9AEA62";
const TEAMS_EMPTY_ICON = require("../../assets/images/team-empty-members-3d.png");

const FONT = {
  heading: fonts.oswaldBold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
  bodySemi: fonts.semiBold,
  bodyBold: fonts.bold,
};

const sportIcons = CREATE_TEAM_SPORT_ICONS;
const defaultIcon = CREATE_TEAM_SPORT_ICONS.Football;

const TeamCard = ({ team, onPress, onLongPress, onEdit, onDelete, canSwipe, T, isDark }) => {
  const scale = useRef(new Animated.Value(1)).current;
  const swipeRef = useRef(null);
  const icon = sportIcons[team.sport] || defaultIcon;
  const metaBits = [team.sport, team.teamType || "Team", team.ageGroup].filter(Boolean);

  const closeSwipe = () => swipeRef.current?.close?.();

  const renderRightActions = () => (
    <View style={S.swipeActions}>
      <TouchableOpacity
        style={S.swipeEdit}
        activeOpacity={0.85}
        onPress={() => {
          closeSwipe();
          onEdit?.(team);
        }}
        accessibilityLabel="Edit team"
        accessibilityRole="button"
      >
        <Ionicons name="create-outline" size={20} color="#FFFFFF" />
        <Text style={S.swipeActionText}>Edit</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={S.swipeDelete}
        activeOpacity={0.85}
        onPress={() => {
          closeSwipe();
          onDelete?.(team);
        }}
        accessibilityLabel="Delete team"
        accessibilityRole="button"
      >
        <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
        <Text style={S.swipeActionText}>Delete</Text>
      </TouchableOpacity>
    </View>
  );

  const card = (
    <Animated.View style={{ transform: [{ scale }] }}>
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => onPress(team)}
        onPressIn={() =>
          Animated.spring(scale, { toValue: 0.98, useNativeDriver: true, speed: 50 }).start()
        }
        onPressOut={() =>
          Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 20 }).start()
        }
        onLongPress={onLongPress ? () => onLongPress(team) : undefined}
        delayLongPress={350}
        style={[
          S.card,
          {
            backgroundColor: T.surface,
            borderColor: isDark ? T.border : "#ECEEF2",
            shadowOpacity: isDark ? 0 : 0.06,
            elevation: isDark ? 0 : 2,
          },
        ]}
        accessibilityLabel={`${team.teamName}, ${team.sport} team`}
        accessibilityRole="button"
        accessibilityHint={
          canSwipe
            ? "Opens team dashboard. Swipe left for edit and delete"
            : "Opens team dashboard"
        }
      >
        <View
          style={[
            S.cardIcon,
            { backgroundColor: isDark ? T.surfaceAlt : "#111827" },
          ]}
        >
          <Image source={icon} style={S.cardIconImg} resizeMode="contain" />
        </View>

        <View style={S.cardBody}>
          <Text style={[S.cardTitle, { color: T.textDim }]} numberOfLines={1}>
            {team.teamName}
          </Text>
          {metaBits.length ? (
            <View style={S.metaRow}>
              {metaBits.map((bit, i) => (
                <View key={`${bit}-${i}`} style={S.metaChip}>
                  {i > 0 ? (
                    <Text style={[S.metaDot, { color: T.textMuted }]}>·</Text>
                  ) : null}
                  <Text style={[S.metaText, { color: T.textDim }]} numberOfLines={1}>
                    {bit}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          {team.location ? (
            <View style={S.locationRow}>
              <Ionicons name="location-outline" size={13} color={T.textMuted} />
              <MarqueeText
                style={[S.locationText, { color: T.textMuted }]}
                containerStyle={{ flex: 1 }}
              >
                {team.location}
              </MarqueeText>
            </View>
          ) : null}
        </View>

        <View style={[S.cardChevron, { backgroundColor: isDark ? T.surfaceAlt : "#F3F4F6" }]}>
          <Ionicons name="chevron-forward" size={16} color={T.iconMuted} />
        </View>
      </TouchableOpacity>
    </Animated.View>
  );

  if (!canSwipe) return card;

  return (
    <Swipeable
      ref={swipeRef}
      renderRightActions={renderRightActions}
      overshootRight={false}
      friction={2}
      rightThreshold={40}
    >
      {card}
    </Swipeable>
  );
};

function TeamsEmptyState({
  search,
  teamMode,
  isSignedIn,
  T,
  isDark,
  onCreate,
  onInvites,
  onClearSearch,
}) {
  if (!isSignedIn) {
    return (
      <View style={[S.emptyCard, { backgroundColor: T.surface, borderColor: T.border }]}>
        <View style={[S.emptyIconBadge, { backgroundColor: "rgba(154,234,98,0.16)" }]}>
          <Ionicons name="lock-closed-outline" size={24} color={LIME} />
        </View>
        <Text style={[S.emptyTitle, { color: T.text }]}>Sign in to manage teams</Text>
        <Text style={[S.emptyBody, { color: T.textDim }]}>
          Your owned and joined teams will appear here once you’re signed in.
        </Text>
      </View>
    );
  }

  if (search) {
    return (
      <View style={[S.emptyCard, { backgroundColor: T.surface, borderColor: T.border }]}>
        <View style={[S.emptyIconBadge, { backgroundColor: isDark ? T.surfaceAlt : "#F3F4F6" }]}>
          <Ionicons name="search-outline" size={24} color={T.iconMuted} />
        </View>
        <Text style={[S.emptyTitle, { color: T.text }]}>No matches</Text>
        <Text style={[S.emptyBody, { color: T.textDim }]}>
          Nothing turned up for “{search}”. Try another name, sport, or location.
        </Text>
        <TouchableOpacity
          onPress={onClearSearch}
          style={[S.emptySecondaryBtn, { borderColor: T.border }]}
          activeOpacity={0.85}
        >
          <Text style={[S.emptySecondaryText, { color: T.text }]}>Clear search</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isJoined = teamMode === "joined";

  return (
    <View style={[S.emptyCard, { backgroundColor: T.surface, borderColor: T.border }]}>
      <ExpoImage
        source={TEAMS_EMPTY_ICON}
        style={S.emptyArt}
        contentFit="contain"
        cachePolicy="memory-disk"
        transition={0}
      />
      <Text style={[S.emptyEyebrow, { color: T.textMuted }]}>
        {isJoined ? "JOINED TEAMS" : "YOUR TEAMS"}
      </Text>
      <Text style={[S.emptyTitle, { color: T.text }]}>
        {isJoined ? "You haven’t joined a team" : "Build your first team"}
      </Text>
      <Text style={[S.emptyBody, { color: T.textDim }]}>
        {isJoined
          ? "Accept an invitation and your squads will land here."
          : "Create a team to schedule games, invite players, and keep match day organised."}
      </Text>
      <TouchableOpacity
        onPress={isJoined ? onInvites : onCreate}
        style={S.emptyPrimaryBtn}
        activeOpacity={0.85}
      >
        <Ionicons
          name={isJoined ? "mail-outline" : "add"}
          size={17}
          color="#111827"
        />
        <Text style={S.emptyPrimaryText}>
          {isJoined ? "Check invitations" : "Create a team"}
        </Text>
      </TouchableOpacity>
      {!isJoined ? (
        <TouchableOpacity
          onPress={onInvites}
          style={[S.emptySecondaryBtn, { borderColor: T.border }]}
          activeOpacity={0.85}
        >
          <Text style={[S.emptySecondaryText, { color: T.text }]}>
            View invitations
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const Teams = () => {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { isSignedIn } = useBackendAuth();
  const { isDark } = useAppearance();
  const T = getAppTheme(isDark);

  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [total, setTotal] = useState(0);
  const [teamMode, setTeamMode] = useState("owned");

  const initialSearch = String(params.search || params.q || "").trim();
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const searchTimer = useRef(null);

  const [menuVisible, setMenuVisible] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const mapJoinedTeams = useCallback((invitations, searchStr = "") => {
    const normalizedSearch = searchStr.trim().toLowerCase();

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
        ageGroup: "",
        season: inv.season || "",
        location: inv.location || "",
        teamlogo: inv.teamLogo || null,
        joinedViaInvitation: true,
      }))
      .filter((team) => {
        if (!normalizedSearch) return true;
        return [team.teamName, team.sport, team.location, team.season]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(normalizedSearch));
      });
  }, []);

  const fetchPage = useCallback(
    async (pageNum, searchStr, append = false) => {
      if (!isSignedIn) return;
      try {
        const params = { page: pageNum, limit: PAGE_LIMIT };
        if (searchStr && searchStr.trim()) params.search = searchStr.trim();
        const result = await getTeamsAPI(params);
        const fetched = result.data || result.teams || [];
        const pagination = result.pagination || {};
        setHasNextPage(pagination.hasNextPage || false);
        setTotal(pagination.total || fetched.length);
        setTeams((prev) => (append ? [...prev, ...fetched] : fetched));
        setPage(pageNum);
        if (pageNum === 1 && !searchStr) {
          saveTeamsList(fetched);
        }
      } catch {
        if (!append) setTeams([]);
      }
    },
    [isSignedIn],
  );

  const fetchJoinedTeams = useCallback(
    async (searchStr = "") => {
      if (!isSignedIn) return;
      try {
        const result = await getUserInvitationsAPI();
        const fetched = mapJoinedTeams(result.data || [], searchStr);
        setTeams(fetched);
        setTotal(fetched.length);
        setHasNextPage(false);
        setPage(1);
      } catch {
        setTeams([]);
        setTotal(0);
        setHasNextPage(false);
      }
    },
    [isSignedIn, mapJoinedTeams],
  );

  const initialLoad = useCallback(async () => {
    if (!isSignedIn) {
      setTeams([]);
      setTotal(0);
      setLoading(false);
      return;
    }

    if (teamMode === "joined") {
      setLoading(true);
      await fetchJoinedTeams(search);
      setLoading(false);
      return;
    }

    const cached = await loadTeamsList();
    if (cached) {
      setTeams(cached);
      setLoading(false);
      fetchPage(1, search, false);
    } else {
      setLoading(true);
      await fetchPage(1, search, false);
      setLoading(false);
    }
  }, [isSignedIn, search, fetchPage, fetchJoinedTeams, teamMode]);

  useAIRefresh(["teams", "roster"], initialLoad);

  useFocusEffect(
    useCallback(() => {
      initialLoad();
    }, [initialLoad]),
  );

  // Home search overlay can land here with ?search=
  useEffect(() => {
    const next = String(params.search || params.q || "").trim();
    if (!next || next === search) return;
    setSearchInput(next);
    setSearch(next);
  }, [params.search, params.q]);

  const onRefresh = async () => {
    setRefreshing(true);
    if (teamMode === "joined") {
      await fetchJoinedTeams(search);
    } else {
      await fetchPage(1, search, false);
    }
    setRefreshing(false);
  };

  const loadMore = async () => {
    if (teamMode === "joined" || loadingMore || !hasNextPage) return;
    setLoadingMore(true);
    await fetchPage(page + 1, search, true);
    setLoadingMore(false);
  };

  const handleSearchChange = (text) => {
    setSearchInput(text);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(async () => {
      setSearch(text);
      setLoading(true);
      if (teamMode === "joined") {
        await fetchJoinedTeams(text);
      } else {
        await fetchPage(1, text, false);
      }
      setLoading(false);
    }, 400);
  };

  const clearSearch = () => handleSearchChange("");

  const switchTeamMode = async (nextMode) => {
    if (nextMode === teamMode) return;
    setTeamMode(nextMode);
    setSearch(searchInput);
    setLoading(true);
    if (nextMode === "joined") {
      await fetchJoinedTeams(searchInput);
    } else {
      await fetchPage(1, searchInput, false);
    }
    setLoading(false);
  };

  const handleTeamPress = useCallback(
    (team) => {
      router.push({ pathname: `/team/${team._id}`, params: { backTo: "/(tabs)/teams" } });
    },
    [router],
  );

  const openMenu = (team) => {
    setSelectedTeam(team);
    setMenuVisible(true);
  };
  const closeMenu = () => setMenuVisible(false);

  const editTeam = useCallback(
    (team) => {
      if (!team?._id) return;
      router.push({
        pathname: "/(tabs)/CreateTeam",
        params: {
          mode: "edit",
          teamId: team._id,
          backTo: "/(tabs)/teams",
        },
      });
    },
    [router],
  );

  const deleteTeam = useCallback((team) => {
    if (!team?._id) return;
    Alert.alert(
      "Delete Team",
      `Are you sure you want to delete "${team?.teamName}"? This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              await deleteTeamAPI(team._id);
              setTeams((prev) => prev.filter((t) => t._id !== team._id));
              setTotal((prev) => Math.max(0, prev - 1));
              await removeTeamFromCache(team._id);
              await clearUpcomingCache();
            } catch (err) {
              showToast(err?.response?.data?.message || "Failed to delete team", "error");
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  }, []);

  const handleUpdatePress = () => {
    const team = selectedTeam;
    closeMenu();
    setSelectedTeam(null);
    if (!team?._id) return;
    setTimeout(() => editTeam(team), 120);
  };

  const handleDeletePress = () => {
    const team = selectedTeam;
    closeMenu();
    setTimeout(() => {
      setSelectedTeam(null);
      deleteTeam(team);
    }, 300);
  };

  const renderFooter = () => {
    if (loadingMore) {
      return (
        <View style={S.footerLoader}>
          <ActivityIndicator color={T.text} />
        </View>
      );
    }
    if (teamMode === "owned" && hasNextPage) {
      return (
        <TouchableOpacity
          onPress={loadMore}
          style={[S.loadMoreBtn, { backgroundColor: T.surface, borderColor: T.border }]}
          activeOpacity={0.85}
        >
          <Text style={[S.loadMoreText, { color: T.text }]}>Load more</Text>
        </TouchableOpacity>
      );
    }
    return <View style={{ height: 140 }} />;
  };

  return (
    <View style={[S.screen, { backgroundColor: T.bg, paddingTop: insets.top + 8 }]}>
      <StatusBar barStyle={T.statusBar} />

      <View style={S.header}>
        <View style={{ flex: 1 }}>
          <Text style={[S.headerTitle, { color: T.text }]}>Teams</Text>
          <Text style={[S.headerSubtitle, { color: T.textDim }]}>
            Manage squads you own or have joined
          </Text>
        </View>
        <TouchableOpacity
          onPress={() =>
            router.push({ pathname: "/(tabs)/CreateTeam", params: { backTo: "/(tabs)/teams" } })
          }
          style={S.createFab}
          activeOpacity={0.85}
          accessibilityLabel="Create a team"
        >
          <Ionicons name="add" size={22} color="#111827" />
        </TouchableOpacity>
      </View>

      <View style={S.toolbar}>
        <View
          style={[
            S.searchBar,
            { backgroundColor: T.inputBg, borderColor: T.inputBorder },
          ]}
        >
          <Ionicons name="search" size={18} color={T.iconMuted} />
          <TextInput
            style={[S.searchInput, { color: T.text }]}
            placeholder="Search by name or sport"
            placeholderTextColor={T.textMuted}
            value={searchInput}
            onChangeText={handleSearchChange}
          />
          {searchInput.length > 0 ? (
            <TouchableOpacity onPress={clearSearch} hitSlop={10}>
              <Ionicons name="close-circle" size={18} color={T.iconMuted} />
            </TouchableOpacity>
          ) : null}
        </View>
        <TouchableOpacity
          onPress={() =>
            router.push({ pathname: "/tournament", params: { backTo: "/(tabs)/teams" } })
          }
          style={[
            S.trophyBtn,
            {
              backgroundColor: isDark ? "#111827" : "#111827",
              borderColor: isDark ? "#2A2A2E" : "#111827",
            },
          ]}
          accessibilityLabel="Tournaments"
          activeOpacity={0.85}
        >
          <Ionicons name="trophy" size={20} color={LIME} />
        </TouchableOpacity>
      </View>

      <View style={[S.segmentWrap, { backgroundColor: T.segmentBg }]}>
        {[
          { key: "owned", label: "Your teams" },
          { key: "joined", label: "Joined" },
        ].map((item) => {
          const active = teamMode === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              onPress={() => switchTeamMode(item.key)}
              style={[
                S.segmentBtn,
                active && {
                  backgroundColor: isDark ? "#111827" : "#FFFFFF",
                  borderColor: isDark ? LIME : "transparent",
                  borderWidth: isDark ? 1 : 0,
                  shadowOpacity: isDark ? 0 : 0.06,
                  elevation: isDark ? 0 : 2,
                },
              ]}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  S.segmentLabel,
                  {
                    color: active ? (isDark ? LIME : T.text) : T.textMuted,
                    fontFamily: FONT.heading,
                  },
                ]}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {!loading && total > 0 ? (
        <Text style={[S.countLine, { color: T.textMuted }]}>
          Showing {teams.length}
          {total !== teams.length ? ` of ${total}` : ""} team
          {total !== 1 ? "s" : ""}
          {search ? ` for “${search}”` : ""}
        </Text>
      ) : (
        <View style={{ height: 8 }} />
      )}

      {loading ? (
        <SkeletonTeamList count={6} />
      ) : (
        <FlatList
          data={teams}
          keyExtractor={(item) => item._id || item.teamName}
          renderItem={({ item }) => (
            <TeamCard
              team={item}
              onPress={handleTeamPress}
              onLongPress={teamMode === "owned" ? openMenu : undefined}
              onEdit={editTeam}
              onDelete={deleteTeam}
              canSwipe={teamMode === "owned"}
              T={T}
              isDark={isDark}
            />
          )}
          contentContainerStyle={S.listContent}
          showsVerticalScrollIndicator={false}
          maxToRenderPerBatch={10}
          updateCellsBatchingPeriod={50}
          removeClippedSubviews={Platform.OS === "android"}
          windowSize={7}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[T.refresh]}
              tintColor={T.refresh}
            />
          }
          ListEmptyComponent={
            <TeamsEmptyState
              search={search}
              teamMode={teamMode}
              isSignedIn={isSignedIn}
              T={T}
              isDark={isDark}
              onCreate={() =>
                router.push({
                  pathname: "/(tabs)/CreateTeam",
                  params: { backTo: "/(tabs)/teams" },
                })
              }
              onInvites={() => router.push("/(tabs)/invitations")}
              onClearSearch={clearSearch}
            />
          }
          ListFooterComponent={renderFooter}
          onEndReached={loadMore}
          onEndReachedThreshold={0.3}
        />
      )}

      <Modal visible={menuVisible} transparent animationType="slide" onRequestClose={closeMenu}>
        <Pressable onPress={closeMenu} style={S.modalScrim} />
        <View
          style={[
            S.sheet,
            {
              backgroundColor: T.surface,
              borderColor: T.border,
              paddingBottom: insets.bottom + 12,
            },
          ]}
        >
          <View style={[S.sheetHandle, { backgroundColor: T.borderSubtle }]} />
          <View style={[S.sheetHeader, { borderColor: T.borderSubtle }]}>
            <Text style={[S.sheetEyebrow, { color: T.textMuted }]}>SELECTED TEAM</Text>
            <Text style={[S.sheetTitle, { color: T.text }]}>{selectedTeam?.teamName}</Text>
          </View>
          <TouchableOpacity
            onPress={handleUpdatePress}
            activeOpacity={0.7}
            style={S.sheetRow}
          >
            <View style={S.sheetIconLime}>
              <Ionicons name="create-outline" size={19} color={LIME} />
            </View>
            <Text style={[S.sheetRowText, { color: T.text }]}>Update</Text>
          </TouchableOpacity>
          <View style={[S.sheetDivider, { backgroundColor: T.borderSubtle }]} />
          <TouchableOpacity
            onPress={handleDeletePress}
            activeOpacity={0.7}
            style={S.sheetRow}
            disabled={deleting}
          >
            <View style={S.sheetIconDanger}>
              <Ionicons name="trash-outline" size={19} color="#EF4444" />
            </View>
            <Text style={S.sheetDangerText}>Delete</Text>
          </TouchableOpacity>
          <View style={S.sheetCancelWrap}>
            <TouchableOpacity
              onPress={closeMenu}
              activeOpacity={0.7}
              style={[
                S.sheetCancel,
                { backgroundColor: T.surfaceAlt, borderColor: T.border },
              ]}
            >
              <Text style={[S.sheetCancelText, { color: T.textMuted }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const S = StyleSheet.create({
  screen: {
    flex: 1,
    paddingHorizontal: 20,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
  },
  headerTitle: {
    fontFamily: FONT.heading,
    fontSize: 30,
    letterSpacing: 0.3,
    lineHeight: 36,
  },
  headerSubtitle: {
    marginTop: 2,
    fontFamily: FONT.body,
    fontSize: 13,
    lineHeight: 18,
  },
  createFab: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: LIME,
    alignItems: "center",
    justifyContent: "center",
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 14,
  },
  searchBar: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 48,
    borderWidth: 1,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONT.bodyMedium,
    fontSize: 14,
    paddingVertical: 0,
  },
  trophyBtn: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  segmentWrap: {
    flexDirection: "row",
    borderRadius: 14,
    padding: 4,
    marginBottom: 10,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentLabel: {
    fontSize: 13,
  },
  countLine: {
    fontFamily: FONT.body,
    fontSize: 12,
    marginBottom: 10,
  },
  listContent: {
    gap: 10,
    paddingBottom: 8,
  },
  card: {
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    borderWidth: 1,
    shadowColor: "#000",
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  swipeActions: {
    flexDirection: "row",
    alignItems: "stretch",
    marginBottom: 0,
  },
  swipeEdit: {
    width: 76,
    backgroundColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderTopLeftRadius: 16,
    borderBottomLeftRadius: 16,
  },
  swipeDelete: {
    width: 76,
    backgroundColor: "#EF4444",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
  },
  swipeActionText: {
    color: "#FFFFFF",
    fontFamily: FONT.heading,
    fontSize: 12,
  },
  cardIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  cardIconImg: {
    width: 40,
    height: 40,
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  cardTitle: {
    fontFamily: FONT.heading,
    fontSize: 16,
    letterSpacing: 0.1,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  metaChip: {
    flexDirection: "row",
    alignItems: "center",
  },
  metaDot: {
    marginHorizontal: 5,
    fontSize: 12,
  },
  metaText: {
    fontFamily: FONT.bodySemi,
    fontSize: 12,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 1,
  },
  locationText: {
    fontFamily: FONT.body,
    fontSize: 12,
  },
  cardChevron: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyCard: {
    marginTop: 18,
    position: "relative",
    overflow: "hidden",
    borderRadius: 20,
    borderWidth: 1,
    paddingTop: 28,
    paddingBottom: 24,
    paddingHorizontal: 22,
    alignItems: "center",
  },
  emptyIconBadge: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  emptyArt: {
    width: 104,
    height: 104,
    marginBottom: 4,
  },
  emptyEyebrow: {
    marginTop: 4,
    fontFamily: FONT.bodySemi,
    fontSize: 11,
    letterSpacing: 1.3,
  },
  emptyTitle: {
    marginTop: 4,
    fontFamily: FONT.heading,
    fontSize: 24,
    lineHeight: 30,
    textAlign: "center",
    letterSpacing: 0.2,
  },
  emptyBody: {
    marginTop: 8,
    fontFamily: FONT.body,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    maxWidth: 280,
  },
  emptyPrimaryBtn: {
    marginTop: 18,
    backgroundColor: LIME,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 18,
    minWidth: 200,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  emptyPrimaryText: {
    fontFamily: FONT.bodyBold,
    fontSize: 14,
    color: "#111827",
  },
  emptySecondaryBtn: {
    marginTop: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 11,
    paddingHorizontal: 18,
    minWidth: 200,
    alignItems: "center",
  },
  emptySecondaryText: {
    fontFamily: FONT.bodySemi,
    fontSize: 14,
  },
  footerLoader: {
    paddingVertical: 16,
    alignItems: "center",
  },
  loadMoreBtn: {
    marginTop: 8,
    marginBottom: 16,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
    borderWidth: 1,
  },
  loadMoreText: {
    fontFamily: FONT.bodyBold,
    fontSize: 14,
  },
  modalScrim: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginTop: 10,
    marginBottom: 14,
  },
  sheetHeader: {
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    marginBottom: 6,
  },
  sheetEyebrow: {
    fontFamily: FONT.bodySemi,
    fontSize: 11,
    letterSpacing: 1,
  },
  sheetTitle: {
    fontFamily: FONT.bodyBold,
    fontSize: 16,
    marginTop: 3,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    gap: 14,
  },
  sheetIconLime: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "rgba(154,234,98,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetIconDanger: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: "rgba(239,68,68,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  sheetRowText: {
    fontFamily: FONT.bodySemi,
    fontSize: 15,
  },
  sheetDangerText: {
    fontFamily: FONT.bodySemi,
    fontSize: 15,
    color: "#EF4444",
  },
  sheetDivider: {
    height: 1,
    marginHorizontal: 20,
  },
  sheetCancelWrap: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  sheetCancel: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
  },
  sheetCancelText: {
    fontFamily: FONT.bodyBold,
    fontSize: 14,
  },
});

export default Teams;
