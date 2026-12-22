import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { fonts } from "@/constants/typography";
import {
  decideCourtGameJoinRequest,
  hostRetireCourtGamePlayer,
  loadCourtGameJoinRequests,
  readCourtBookingPostState,
  updateCourtBookingPostVisibility,
} from "@/lib/courtBookingPostStore";
import { formatRequestAgo } from "@/lib/courtGameJoinRequests";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { IosSpinner } from "@/components/posts/CourtGameJoinSheet";
import { showToast } from "@/context/ToastContext";

const toPlayerRow = (r) => ({
  id: r.id,
  authorId: r.authorId,
  name: r.name,
  avatar: r.avatar,
  skill: String(r.skill || "NO SKILL").toUpperCase(),
  joinedAgo: formatRequestAgo(r.createdAt),
  request: r,
});

const toRetiredRow = (r) => {
  const info = r.retired || r.hostRetired || {};
  return {
    ...toPlayerRow(r),
    joinedAgo: formatRequestAgo(info.createdAt || r.createdAt),
    selfRetired: Boolean(r.retired),
    hostRetired: Boolean(!r.retired && r.hostRetired),
    retireNote: String(info.note || ""),
  };
};

const HEADER_BG = "#1E333E";
const ACCENT_GREEN = "#00B665";
const LIME = "#9AEA62";
const DEFAULT_PROFILE_IMAGE = require("../assets/images/default_profile.webp");

const TABS = [
  { id: "requests", label: "Requests" },
  { id: "invited", label: "Invited" },
  { id: "playing", label: "Playing" },
  { id: "retired", label: "Retired" },
];

export default function CourtBookingManageScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { isDark } = useAppearance();
  const T = getAppTheme(isDark);
  const { backendUser } = useBackendAuth();

  const bookingId = String(params.bookingId || "");
  const sportTitle = String(params.sport || "Court Booking");
  const timeRange = String(params.timeRange || "");
  const dateDisplay = String(params.dateDisplay || "");
  const venueName = String(params.venueName || "Venue");
  const courtName = String(params.courtName || "Court");
  const ticketCode = String(params.ticketCode || "");

  const hostName =
    backendUser?.name ||
    backendUser?.username ||
    backendUser?.email?.split("@")[0] ||
    "You";
  const hostAvatarUri =
    backendUser?.profileImage ||
    backendUser?.profilePicture ||
    backendUser?.avatar ||
    backendUser?.imageUrl ||
    "";

  const [activeTab, setActiveTab] = useState("playing");
  const [matchFull, setMatchFull] = useState(false);
  const [matchFullBusy, setMatchFullBusy] = useState(false);
  const [matchFullModalOpen, setMatchFullModalOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    readCourtBookingPostState(bookingId).then((state) => {
      if (alive && state?.matchFull) setMatchFull(true);
    });
    return () => {
      alive = false;
    };
  }, [bookingId]);

  const applyMatchFull = useCallback(
    async (next) => {
      if (matchFullBusy) return;
      setMatchFullBusy(true);
      try {
        await updateCourtBookingPostVisibility(bookingId, { matchFull: next });
        setMatchFull(next);
        setMatchFullModalOpen(false);
      } catch (err) {
        Alert.alert("Could not update match", err?.message || "Please try again.");
      } finally {
        setMatchFullBusy(false);
      }
    },
    [matchFullBusy, bookingId],
  );

  const handleConfirmMatchFull = useCallback(() => applyMatchFull(true), [applyMatchFull]);

  const handleToggleMatchFull = useCallback(
    (next) => {
      if (next) setMatchFullModalOpen(true);
      else applyMatchFull(false);
    },
    [applyMatchFull],
  );
  const myId = String(backendUser?._id || backendUser?.id || backendUser?.userId || "");
  const [requests, setRequests] = useState([]);
  const [acceptedPlayers, setAcceptedPlayers] = useState([]);
  const [hasPost, setHasPost] = useState(false);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [decidingId, setDecidingId] = useState("");
  const [invited] = useState([]);
  const [retiredPlayers, setRetiredPlayers] = useState([]);
  const [retireTarget, setRetireTarget] = useState(null);
  const [retireNote, setRetireNote] = useState("");
  const [retiring, setRetiring] = useState(false);
  const keyboardHeight = useKeyboardInset();

  const loadRequests = useCallback(async () => {
    try {
      const { postId, pending, accepted, retired } = await loadCourtGameJoinRequests(
        bookingId,
        myId,
      );
      setHasPost(!!postId);
      setRequests(pending.map(toPlayerRow));
      setAcceptedPlayers(accepted.map(toPlayerRow));
      setRetiredPlayers((retired || []).map(toRetiredRow));
    } catch {
      /* keep last loaded lists; pull to refresh retries */
    } finally {
      setRequestsLoading(false);
      setRefreshing(false);
    }
  }, [bookingId, myId]);

  useFocusEffect(
    useCallback(() => {
      loadRequests();
    }, [loadRequests]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadRequests();
  }, [loadRequests]);

  const hostRow = useMemo(
    () => ({
      id: "host",
      name: hostName,
      avatar: hostAvatarUri,
      isHost: true,
      skill: "NO SKILL",
      joinedAgo: "",
    }),
    [hostName, hostAvatarUri],
  );
  const playing = useMemo(
    () => [hostRow, ...acceptedPlayers],
    [hostRow, acceptedPlayers],
  );
  const retired = retiredPlayers;

  const counts = useMemo(
    () => ({
      requests: requests.length,
      invited: invited.length,
      playing: playing.length,
      retired: retired.length,
    }),
    [requests.length, invited.length, playing.length, retired.length],
  );

  const currentList = useMemo(() => {
    if (activeTab === "requests") return requests;
    if (activeTab === "invited") return invited;
    if (activeTab === "retired") return retired;
    return playing;
  }, [activeTab, requests, invited, playing, retired]);

  const handleInvite = useCallback(() => {
    router.push({
      pathname: "/court-booking-add-players",
      params: { bookingId, sport: sportTitle, timeRange, dateDisplay, venueName, courtName, ticketCode },
    });
  }, [router, bookingId, sportTitle, timeRange, dateDisplay, venueName, courtName, ticketCode]);

  const handleRetire = useCallback((player) => {
    setRetireNote("");
    setRetireTarget(player);
  }, []);

  const closeRetireModal = useCallback(() => {
    if (retiring) return;
    setRetireTarget(null);
    setRetireNote("");
  }, [retiring]);

  const handleConfirmRetire = useCallback(async () => {
    if (!retireTarget || retiring) return;
    setRetiring(true);
    try {
      const trimmedNote = retireNote.trim();
      await hostRetireCourtGamePlayer(bookingId, retireTarget.request, trimmedNote, {
        hostName,
        hostAvatar: hostAvatarUri,
      });
      setAcceptedPlayers((prev) => prev.filter((p) => p.id !== retireTarget.id));
      setRetiredPlayers((prev) => [
        {
          ...retireTarget,
          joinedAgo: "Just now",
          selfRetired: false,
          hostRetired: true,
          retireNote: trimmedNote,
        },
        ...prev.filter((p) => p.id !== retireTarget.id),
      ]);
      setRetireTarget(null);
      setRetireNote("");
      showToast(`${retireTarget.name} was retired from the game`, "success");
    } catch (err) {
      Alert.alert("Could not retire player", err?.message || "Please try again.");
    } finally {
      setRetiring(false);
    }
  }, [retireTarget, retiring, retireNote, bookingId, hostName, hostAvatarUri]);

  const handleRestore = useCallback(
    async (player) => {
      if (decidingId || !player?.request) return;
      setDecidingId(player.id);
      try {
        await decideCourtGameJoinRequest(bookingId, player.request, true, {
          hostName,
          hostAvatar: hostAvatarUri,
        });
        setRetiredPlayers((prev) => prev.filter((p) => p.id !== player.id));
        setAcceptedPlayers((prev) => [
          ...prev.filter((p) => p.id !== player.id),
          { ...player, selfRetired: false, hostRetired: false, retireNote: "", joinedAgo: "Just now" },
        ]);
        showToast(`${player.name} added back to the game`, "success");
      } catch (err) {
        Alert.alert("Could not add back", err?.message || "Please try again.");
      } finally {
        setDecidingId("");
      }
    },
    [decidingId, bookingId, hostName, hostAvatarUri],
  );

  const decideRequest = useCallback(
    async (player, accept) => {
      if (decidingId) return;
      setDecidingId(player.id);
      try {
        const { filled } = await decideCourtGameJoinRequest(bookingId, player.request, accept, {
          hostName,
          hostAvatar: hostAvatarUri,
        });
        setRequests((prev) => prev.filter((p) => p.id !== player.id));
        if (accept) {
          setAcceptedPlayers((prev) => [
            ...prev.filter((p) => p.id !== player.id),
            { ...player, joinedAgo: "Just now" },
          ]);
        }
        if (filled && !matchFull) {
          Alert.alert(
            "All spots filled",
            "Every spot in this game is now taken. Mark the match as full to hide it from Posts?",
            [
              { text: "Not now", style: "cancel" },
              { text: "Mark Full", onPress: () => applyMatchFull(true) },
            ],
          );
        }
      } catch (err) {
        Alert.alert(
          accept ? "Could not accept" : "Could not decline",
          err?.message || "Please try again.",
        );
      } finally {
        setDecidingId("");
      }
    },
    [decidingId, bookingId, hostName, hostAvatarUri, matchFull, applyMatchFull],
  );

  const handleAcceptRequest = useCallback((player) => decideRequest(player, true), [decideRequest]);

  const handleDeclineRequest = useCallback(
    (player) => {
      Alert.alert("Decline request", `Decline ${player.name}'s request to join?`, [
        { text: "Cancel", style: "cancel" },
        { text: "Decline", style: "destructive", onPress: () => decideRequest(player, false) },
      ]);
    },
    [decideRequest],
  );

  const handleSeeReputation = useCallback((player) => {
    Alert.alert(
      `${player.name}'s Reputation`,
      player.isHost
        ? "Verified host • 100% show-up rate on PlayFlash."
        : "PlayFlash player reputation details.",
    );
  }, []);

  const pageBg = isDark ? T.bg : "#F3F4F6";
  const cardBg = isDark ? "#1C1C1E" : "#FFFFFF";
  const cardBorder = isDark ? "#2C2C2E" : "#E5E7EB";
  const textPrimary = isDark ? "#F5F5F7" : "#111827";
  const textMuted = isDark ? "#A1A1AA" : "#6B7280";

  const summaryLine = [sportTitle, timeRange, dateDisplay, "Beginner +"]
    .filter(Boolean)
    .join("  /  ");

  return (
    <View style={[S.root, { backgroundColor: pageBg }]}>
      <StatusBar barStyle="light-content" backgroundColor={HEADER_BG} />

      {/* Top Dark Header */}
      <View style={[S.header, { paddingTop: insets.top + 8 }]}>
        <View style={S.topBar}>
          <TouchableOpacity
            onPress={() => router.back()}
            hitSlop={10}
            style={S.iconBtn}
            activeOpacity={0.75}
          >
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>

          <TouchableOpacity
            onPress={handleInvite}
            hitSlop={10}
            style={S.addSquareBtn}
            activeOpacity={0.8}
          >
            <Ionicons name="add" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <View style={S.titleRow}>
          <Text style={S.headerTitle}>Manage</Text>

          <View style={S.matchFullWrap}>
            <Text style={S.matchFullLabel}>Match Full</Text>
            <Switch
              value={matchFull}
              disabled={matchFullBusy}
              onValueChange={handleToggleMatchFull}
              trackColor={{ false: "rgba(255,255,255,0.22)", true: ACCENT_GREEN }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {/* Tabs */}
        <View style={S.tabsRow}>
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <Pressable
                key={tab.id}
                onPress={() => setActiveTab(tab.id)}
                style={S.tabItem}
              >
                <Text
                  style={[
                    S.tabText,
                    active ? S.tabTextActive : S.tabTextInactive,
                  ]}
                  numberOfLines={1}
                >
                  {tab.label} ({counts[tab.id]})
                </Text>
                <View
                  style={[
                    S.tabIndicator,
                    active && { backgroundColor: LIME },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Summary Strip */}
      <View style={[S.summaryStrip, { borderBottomColor: cardBorder }]}>
        <Text style={[S.summaryText, { color: textPrimary }]}>{summaryLine}</Text>
      </View>

      {/* Player List */}
      <ScrollView
        contentContainerStyle={[
          S.listContent,
          { paddingBottom: Math.max(insets.bottom, 20) + 16 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={ACCENT_GREEN}
            colors={[ACCENT_GREEN]}
          />
        }
      >
        {activeTab === "requests" && requestsLoading ? (
          <ActivityIndicator color={ACCENT_GREEN} style={{ marginTop: 32 }} />
        ) : currentList.length === 0 ? (
          <View
            style={[
              S.emptyCard,
              { backgroundColor: cardBg, borderColor: cardBorder },
            ]}
          >
            <View
              style={[
                S.emptyIconCircle,
                { backgroundColor: isDark ? "#232326" : "#F3F4F6" },
              ]}
            >
              <Ionicons
                name={
                  activeTab === "requests"
                    ? "mail-open-outline"
                    : activeTab === "invited"
                      ? "paper-plane-outline"
                      : "people-outline"
                }
                size={26}
                color={ACCENT_GREEN}
              />
            </View>
            <Text style={[S.emptyTitle, { color: textPrimary }]}>
              {activeTab === "requests"
                ? "No join requests yet"
                : activeTab === "invited"
                  ? "No pending invites"
                  : activeTab === "retired"
                    ? "No retired players"
                    : "No players yet"}
            </Text>
            <Text style={[S.emptySub, { color: textMuted }]}>
              {activeTab === "retired"
                ? "Players who leave the game, or that you retire, will appear here."
                : activeTab === "requests"
                  ? hasPost
                    ? "Players who tap Join Game on your post will appear here."
                    : "Post this game with Public & Post so players can request to join."
                  : "Share your game link to invite friends to this court booking."}
            </Text>
            {activeTab !== "retired" ? (
              <TouchableOpacity
                onPress={handleInvite}
                activeOpacity={0.85}
                style={S.inviteBtn}
              >
                <Ionicons name="person-add-outline" size={16} color="#111827" />
                <Text style={S.inviteBtnText}>Invite Players</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          currentList.map((player) => (
            <View
              key={player.id}
              style={[
                S.playerCard,
                { backgroundColor: cardBg, borderColor: cardBorder },
              ]}
            >
              <View style={S.playerTop}>
                <LinearGradient
                  colors={player.isHost ? [LIME, ACCENT_GREEN] : [cardBorder, cardBorder]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={S.avatarRing}
                >
                  <View
                    style={[
                      S.avatarInner,
                      { backgroundColor: isDark ? "#1F2A24" : "#F0FDF4" },
                    ]}
                  >
                    <ExpoImage
                      source={player.avatar ? { uri: player.avatar } : DEFAULT_PROFILE_IMAGE}
                      style={S.avatarPhoto}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  </View>
                </LinearGradient>

                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={S.nameRow}>
                    <Text
                      style={[S.playerName, { color: textPrimary }]}
                      numberOfLines={1}
                    >
                      {player.name}
                    </Text>
                    {player.isHost ? (
                      <View style={S.hostBadge}>
                        <Text style={S.hostBadgeText}>HOST</Text>
                      </View>
                    ) : player.joinedAgo ? (
                      <Text style={[S.timeAgo, { color: textMuted }]}>
                        {player.joinedAgo}
                      </Text>
                    ) : null}
                  </View>

                  <View
                    style={[
                      S.skillPill,
                      {
                        borderColor: player.isHost ? cardBorder : ACCENT_GREEN,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        S.skillText,
                        { color: player.isHost ? textMuted : ACCENT_GREEN },
                      ]}
                    >
                      {player.skill}
                    </Text>
                  </View>
                </View>
              </View>

              {player.selfRetired || player.hostRetired ? (
                <View
                  style={[
                    S.retireNoteBox,
                    {
                      backgroundColor: isDark ? "#2A1C1C" : "#FEF2F2",
                      borderColor: isDark ? "#4B2323" : "#FECACA",
                    },
                  ]}
                >
                  <View style={S.retireNoteHead}>
                    <Ionicons name="exit-outline" size={14} color="#EF4444" />
                    <Text style={S.retireNoteLabel}>
                      {player.selfRetired ? "Left the game" : "Retired by you"}
                    </Text>
                  </View>
                  <Text
                    style={[
                      S.retireNoteText,
                      { color: player.retireNote ? textPrimary : textMuted },
                    ]}
                  >
                    {player.retireNote
                      ? `“${player.retireNote}”`
                      : player.selfRetired
                        ? "No reason given"
                        : "No note added"}
                  </Text>
                </View>
              ) : null}

              <View style={[S.cardDivider, { backgroundColor: cardBorder }]} />

              <View style={S.cardFooter}>
                <Pressable onPress={() => handleSeeReputation(player)}>
                  <Text style={[S.reputationLink, { color: textPrimary }]}>
                    See Reputation
                  </Text>
                </Pressable>

                {activeTab === "playing" && !player.isHost ? (
                  <TouchableOpacity
                    onPress={() => handleRetire(player)}
                    activeOpacity={0.8}
                    style={[S.outlineBtn, { borderColor: cardBorder }]}
                  >
                    <Text style={[S.outlineBtnText, { color: textPrimary }]}>
                      RETIRE
                    </Text>
                  </TouchableOpacity>
                ) : activeTab === "retired" && !player.selfRetired ? (
                  decidingId === player.id ? (
                    <ActivityIndicator color={ACCENT_GREEN} />
                  ) : (
                    <TouchableOpacity
                      onPress={() => handleRestore(player)}
                      disabled={!!decidingId}
                      activeOpacity={0.8}
                      style={[S.outlineBtn, { borderColor: ACCENT_GREEN }]}
                    >
                      <Text style={[S.outlineBtnText, { color: ACCENT_GREEN }]}>
                        ADD BACK
                      </Text>
                    </TouchableOpacity>
                  )
                ) : activeTab === "requests" ? (
                  decidingId === player.id ? (
                    <ActivityIndicator color={ACCENT_GREEN} />
                  ) : (
                    <View style={S.requestActions}>
                      <TouchableOpacity
                        onPress={() => handleDeclineRequest(player)}
                        disabled={!!decidingId}
                        activeOpacity={0.8}
                        style={[S.outlineBtn, { borderColor: cardBorder }]}
                      >
                        <Text style={[S.outlineBtnText, { color: textMuted }]}>DECLINE</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleAcceptRequest(player)}
                        disabled={!!decidingId}
                        activeOpacity={0.85}
                        style={S.acceptBtn}
                      >
                        <Text style={S.acceptBtnText}>ACCEPT</Text>
                      </TouchableOpacity>
                    </View>
                  )
                ) : null}
              </View>
            </View>
          ))
        )}
      </ScrollView>

      {/* Match Full Confirmation Modal */}
      <Modal
        visible={matchFullModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMatchFullModalOpen(false)}
        statusBarTranslucent
      >
        <Pressable
          style={S.modalBackdrop}
          onPress={() => setMatchFullModalOpen(false)}
        >
          <Pressable
            style={[
              S.modalCard,
              { backgroundColor: cardBg, borderColor: cardBorder },
            ]}
            onPress={() => {}}
          >
            <Text style={S.modalEyebrow}>MATCH FULL</Text>
            <Text style={[S.modalTitle, { color: textPrimary }]}>
              Making Match Full?
            </Text>
            <Text style={[S.modalBody, { color: textMuted }]}>
              Your public post will be hidden from the Posts feed until you turn Match Full off. Sent invites can still be accepted by your playpals.
            </Text>

            <View style={S.modalActions}>
              <TouchableOpacity
                onPress={() => setMatchFullModalOpen(false)}
                disabled={matchFullBusy}
                activeOpacity={0.8}
                style={[S.modalCancelBtn, { borderColor: cardBorder }]}
              >
                <Text style={[S.modalCancelText, { color: textMuted }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmMatchFull}
                disabled={matchFullBusy}
                activeOpacity={0.88}
                style={[S.modalOkBtn, matchFullBusy && { opacity: 0.7 }]}
              >
                {matchFullBusy ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={S.modalOkText}>OK</Text>
                )}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Retire Player Modal */}
      <Modal
        visible={Boolean(retireTarget)}
        transparent
        animationType="slide"
        onRequestClose={closeRetireModal}
        statusBarTranslucent
      >
        <Pressable style={S.sheetBackdrop} onPress={closeRetireModal} />
        <View
          style={[
            S.sheet,
            {
              backgroundColor: cardBg,
              paddingBottom:
                keyboardHeight > 0 ? keyboardHeight + 14 : Math.max(insets.bottom, 16) + 8,
            },
          ]}
        >
          <View style={[S.sheetHandle, { backgroundColor: cardBorder }]} />
          <Text style={[S.modalTitle, { color: textPrimary }]}>
            {`Retire ${retireTarget?.name || "player"}?`}
          </Text>
          <Text style={[S.modalBody, { color: textMuted, marginTop: 6, marginBottom: 0 }]}>
            {`${retireTarget?.name || "This player"} will see this in their notifications. Adding a note is optional.`}
          </Text>
          <TextInput
            value={retireNote}
            onChangeText={setRetireNote}
            placeholder="Note (optional)"
            placeholderTextColor={textMuted}
            multiline
            maxLength={280}
            editable={!retiring}
            style={[
              S.retireInput,
              {
                color: textPrimary,
                borderColor: cardBorder,
                backgroundColor: isDark ? "#232326" : "#F9FAFB",
              },
            ]}
          />
          <View style={S.retireActions}>
            <TouchableOpacity
              onPress={closeRetireModal}
              disabled={retiring}
              activeOpacity={0.85}
              style={[S.retireBtn, { backgroundColor: isDark ? "#2C2C2E" : "#F3F4F6" }]}
            >
              <Text style={[S.retireBtnText, { color: textPrimary }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleConfirmRetire}
              disabled={retiring}
              activeOpacity={0.85}
              style={[S.retireBtn, { backgroundColor: "#EF4444" }]}
            >
              {retiring ? (
                <IosSpinner size={20} color="#FFFFFF" />
              ) : (
                <Text style={[S.retireBtnText, { color: "#FFFFFF" }]}>Retire</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const S = StyleSheet.create({
  root: { flex: 1 },
  header: {
    backgroundColor: HEADER_BG,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    overflow: "hidden",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  iconBtn: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  addSquareBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  headerTitle: {
    fontSize: 30,
    fontFamily: fonts.oswaldBold,
    color: "#FFFFFF",
    letterSpacing: 0.3,
  },
  matchFullWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  matchFullLabel: {
    fontSize: 13,
    fontFamily: fonts.semiBold,
    color: "rgba(255,255,255,0.9)",
  },
  tabsRow: {
    flexDirection: "row",
    marginHorizontal: -6,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    paddingTop: 6,
  },
  tabText: {
    fontSize: 12,
    fontFamily: fonts.bold,
    marginBottom: 10,
  },
  tabTextActive: {
    color: LIME,
  },
  tabTextInactive: {
    color: "rgba(255,255,255,0.68)",
  },
  tabIndicator: {
    height: 3,
    width: "75%",
    borderRadius: 2,
    backgroundColor: "transparent",
  },
  summaryStrip: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    alignItems: "center",
  },
  summaryText: {
    fontSize: 13,
    fontFamily: fonts.semiBold,
    textAlign: "center",
    lineHeight: 19,
  },
  listContent: {
    paddingHorizontal: 14,
    gap: 14,
  },
  playerCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    shadowColor: "#0F172A",
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  playerTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatarRing: {
    width: 56,
    height: 56,
    borderRadius: 28,
    padding: 2.5,
  },
  avatarInner: {
    flex: 1,
    borderRadius: 26,
    overflow: "hidden",
  },
  avatarPhoto: {
    width: "100%",
    height: "100%",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  playerName: {
    fontSize: 15,
    fontFamily: fonts.bold,
    flexShrink: 1,
  },
  hostBadge: {
    backgroundColor: "#111827",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  hostBadgeText: {
    fontSize: 9,
    fontFamily: fonts.bold,
    letterSpacing: 0.8,
    color: LIME,
  },
  timeAgo: {
    fontSize: 11,
    fontFamily: fonts.regular,
  },
  retireNoteBox: {
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  retireNoteHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  retireNoteLabel: {
    fontSize: 11,
    fontFamily: fonts.bold,
    letterSpacing: 0.4,
    color: "#EF4444",
  },
  retireNoteText: {
    marginTop: 4,
    fontSize: 13,
    fontFamily: fonts.medium,
    lineHeight: 18,
  },
  skillPill: {
    marginTop: 8,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  skillText: {
    fontSize: 10,
    fontFamily: fonts.bold,
    letterSpacing: 0.6,
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 14,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  reputationLink: {
    fontSize: 13,
    fontFamily: fonts.bold,
    textDecorationLine: "underline",
  },
  outlineBtn: {
    borderWidth: 1.2,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  outlineBtnText: {
    fontSize: 12,
    fontFamily: fonts.bold,
    letterSpacing: 0.6,
  },
  requestActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  acceptBtn: {
    backgroundColor: ACCENT_GREEN,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  acceptBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontFamily: fonts.bold,
    letterSpacing: 0.6,
  },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 26,
    alignItems: "center",
    gap: 8,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 18,
    fontFamily: fonts.oswaldBold,
    letterSpacing: 0.2,
  },
  emptySub: {
    fontSize: 13,
    fontFamily: fonts.regular,
    textAlign: "center",
    lineHeight: 19,
  },
  inviteBtn: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: LIME,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  inviteBtnText: {
    fontSize: 13,
    fontFamily: fonts.bold,
    color: "#111827",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.52)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 22,
  },
  modalCard: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  modalEyebrow: {
    fontSize: 26,
    fontFamily: fonts.oswaldBold,
    color: "#E05344",
    letterSpacing: 1.2,
  },
  modalTitle: {
    marginTop: 10,
    fontSize: 18,
    fontFamily: fonts.oswaldBold,
    letterSpacing: 0.2,
    textAlign: "center",
  },
  modalBody: {
    marginTop: 8,
    fontSize: 14,
    fontFamily: fonts.regular,
    textAlign: "center",
    lineHeight: 20,
  },
  modalActions: {
    marginTop: 22,
    width: "100%",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
  },
  modalCancelBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: {
    fontSize: 13,
    fontFamily: fonts.semiBold,
  },
  modalOkBtn: {
    backgroundColor: ACCENT_GREEN,
    borderRadius: 10,
    paddingHorizontal: 28,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  modalOkText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontFamily: fonts.bold,
    letterSpacing: 0.6,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 14,
  },
  retireInput: {
    minHeight: 92,
    maxHeight: 160,
    marginTop: 16,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 15,
    fontFamily: fonts.regular,
    textAlignVertical: "top",
  },
  retireActions: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
  },
  retireBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  retireBtnText: {
    fontSize: 15,
    fontFamily: fonts.bold,
  },
});
