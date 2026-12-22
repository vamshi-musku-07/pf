import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useAppearance } from "@/context/AppearanceContext";
import { getAppTheme } from "@/constants/appearanceTheme";
import { fonts } from "@/constants/typography";
import { getAccessToken } from "@/lib/tokenStorage";
import {
  fetchMyPlayBookings,
  partnerMediaUrl,
  playImageUrl,
} from "@/components/courts/courtsApi";
import {
  playEnded,
  playMoment,
  playSlotPhase,
  playTicketPaidRupees,
} from "@/components/courts/playTicketTime";
import PlayTicketScreen from "@/components/courts/PlayTicketScreen";
import { CourtsAuthProvider } from "@/components/courts/useCourtsAuth";
import GameStatsCard from "@/components/health/GameStatsCard";
import { readCourtBookingInvites } from "@/lib/courtBookingInvites";
import useKeyboardInset from "@/hooks/useKeyboardInset";
import { IosSpinner } from "@/components/posts/CourtGameJoinSheet";
import { showToast } from "@/context/ToastContext";
import {
  ensureCourtGamePostRef,
  readCourtBookingPostState,
  retireFromCourtGame,
  updateCourtBookingPostVisibility,
  writeCourtBookingPostState,
} from "@/lib/courtBookingPostStore";
import { buildCourtGamePostContent } from "@/lib/courtGamePostFormat";
import { createCommunityPostAPI } from "@/services/CommunityPostApi";

const HEADER_BG = "#1E333E";
const COURT_FALLBACK_IMAGE = require("../assets/play/venue-rooftop-court.png");
const DEFAULT_PROFILE_IMAGE = require("../assets/images/default_profile.webp");
const PLAYER_ICONS = {
  cohost: require("../assets/images/players/players-cohost-cap-3d.png"),
  add: require("../assets/images/players/players-add-3d.png"),
  manage: require("../assets/images/players/players-manage-3d.png"),
  cover: require("../assets/images/players/players-cover-shield-3d.png"),
  group: require("../assets/images/players/players-group-3d.png"),
};
const ACCENT_GREEN = "#00B665";

function slotClock(min) {
  const total = Number(min || 0);
  const hour = Math.floor(total / 60) % 24;
  const minute = total % 60;
  const suffix = hour >= 12 ? "PM" : "AM";
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

function ordinalDay(day) {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

function formatHeaderDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  const day = ordinalDay(d.getDate());
  const month = d.toLocaleDateString("en-US", { month: "short" });
  const weekday = d.toLocaleDateString("en-US", { weekday: "short" });
  return `${day} ${month}, ${weekday}`;
}

function parseBookingParam(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function CourtBookingBody() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const headerHeight = insets.top + Math.round(Math.min(screenWidth * 0.62, 280));
  const { isDark } = useAppearance();
  const T = getAppTheme(isDark);
  const { backendUser } = useBackendAuth();

  const bookingId = String(params.bookingId || "");
  const isJoinedGuest = String(params.isJoinedGuest || "") === "1";
  const guestHostName = String(params.hostName || "");
  const guestPostId = String(params.postId || "");
  const initialBooking = useMemo(
    () => parseBookingParam(params.booking),
    [params.booking],
  );

  const [booking, setBooking] = useState(initialBooking);
  const [loading, setLoading] = useState(!initialBooking);
  const [ticketOpen, setTicketOpen] = useState(false);
  const [isPrivate, setIsPrivate] = useState(true);
  const [postDescription, setPostDescription] = useState("");
  const [postPlayersCount, setPostPlayersCount] = useState("2");
  const [postingGame, setPostingGame] = useState(false);
  const [postedGame, setPostedGame] = useState(false);
  const [matchFull, setMatchFull] = useState(false);
  const [switchingVisibility, setSwitchingVisibility] = useState(false);
  const [playersOpen, setPlayersOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [retireOpen, setRetireOpen] = useState(false);
  const [retireNote, setRetireNote] = useState("");
  const [retiring, setRetiring] = useState(false);
  const keyboardHeight = useKeyboardInset();

  const refreshBooking = useCallback(async () => {
    if (!bookingId) return;
    try {
      const token = await getAccessToken();
      if (!token) return;
      const data = await fetchMyPlayBookings(token);
      const list = Array.isArray(data?.bookings) ? data.bookings : [];
      const found = list.find(
        (b) => String(b.id || b.publicId || "") === bookingId,
      );
      if (found) setBooking(found);
    } catch {
      /* keep current booking snapshot */
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    if (!initialBooking) refreshBooking();
  }, [initialBooking, refreshBooking]);

  const handleCloseTicket = useCallback(() => {
    setTicketOpen(false);
    refreshBooking();
  }, [refreshBooking]);

  const myDisplayName =
    backendUser?.name ||
    backendUser?.username ||
    backendUser?.email?.split("@")[0] ||
    "You";
  const hostName = isJoinedGuest && guestHostName ? guestHostName : myDisplayName;
  const hostAvatarUri =
    backendUser?.profileImage ||
    backendUser?.profilePicture ||
    backendUser?.avatar ||
    backendUser?.imageUrl ||
    "";
  const myId = String(backendUser?._id || backendUser?.id || backendUser?.userId || "");

  const closeRetire = useCallback(() => {
    if (retiring) return;
    setRetireOpen(false);
    setRetireNote("");
  }, [retiring]);

  const handleConfirmRetire = useCallback(async () => {
    if (retiring) return;
    setRetiring(true);
    try {
      await retireFromCourtGame(guestPostId, myId, retireNote, {
        myName: myDisplayName,
        myAvatar: hostAvatarUri,
      });
      setRetireOpen(false);
      setRetireNote("");
      showToast("You've retired from this game", "success");
      router.back();
    } catch (err) {
      Alert.alert("Could not retire", err?.message || "Please try again.");
    } finally {
      setRetiring(false);
    }
  }, [retiring, guestPostId, myId, retireNote, myDisplayName, hostAvatarUri, router]);
  const [invitedPlayers, setInvitedPlayers] = useState([]);
  const [joinedPlayers, setJoinedPlayers] = useState([]);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      readCourtBookingInvites(bookingId).then((list) => {
        if (alive) setInvitedPlayers(list);
      });
      readCourtBookingPostState(bookingId).then((state) => {
        if (!alive || !state) return;
        setMatchFull(!!state.matchFull);
        setJoinedPlayers(Array.isArray(state.acceptedPlayers) ? state.acceptedPlayers : []);
        if (state.postId) {
          setPostedGame(true);
          setIsPrivate(!!state.isPrivate);
          if (state.playersNeeded) setPostPlayersCount(String(state.playersNeeded));
          setPostDescription(String(state.description || ""));
          if (!isJoinedGuest) ensureCourtGamePostRef(bookingId);
        } else {
          setPostedGame(false);
        }
      });
      return () => {
        alive = false;
      };
    }, [bookingId, isJoinedGuest]),
  );
  const players = useMemo(
    () => [
      {
        id: "host",
        name: hostName,
        role: "Host",
        avatarUri: isJoinedGuest ? "" : hostAvatarUri,
      },
      ...(isJoinedGuest
        ? [{ id: "me-joined", name: myDisplayName, role: "Joined", avatarUri: hostAvatarUri }]
        : []),
      ...joinedPlayers.map((p) => ({
        id: `joined-${p.id}`,
        name: p.name,
        role: "Joined",
        avatarUri: p.avatar || "",
      })),
      ...invitedPlayers.map((p) => ({
        id: `invite-${p.id}`,
        name: p.name,
        role: "Invited",
        avatarUri: p.imageUri || "",
      })),
    ],
    [hostName, hostAvatarUri, isJoinedGuest, myDisplayName, joinedPlayers, invitedPlayers],
  );

  const sportTitle = booking?.sport || "Court Booking";
  const timeRange = booking?.timeRangeOverride
    ? String(booking.timeRangeOverride)
    : booking
      ? `${slotClock(booking.startMin)} - ${slotClock(booking.endMin)}`
      : "";
  const dateDisplay = booking?.dateDisplayOverride
    ? String(booking.dateDisplayOverride)
    : booking
      ? formatHeaderDate(booking.date)
      : "";
  const venueName = booking?.venueName || "Venue";
  const courtName = booking?.courtName || "Court";
  const ticketCode = booking?.ticket?.code || "";
  const phase = booking ? playSlotPhase(booking) : "upcoming";
  const slotEndMs = booking ? playMoment(booking, booking.endMin, { field: "end" }) : 0;
  const canPostGame = !!booking && !playEnded(booking);
  const paidRupees = booking ? playTicketPaidRupees(booking) : 0;
  const coverCandidates = useMemo(() => {
    const raw = booking?.cover;
    if (!raw) return [];
    return [
      playImageUrl(raw, "detail"),
      playImageUrl(raw, "card"),
      partnerMediaUrl(raw),
    ].filter((url, i, all) => url && /^https?:\/\//i.test(url) && all.indexOf(url) === i);
  }, [booking?.cover]);
  const [coverIndex, setCoverIndex] = useState(0);
  useEffect(() => setCoverIndex(0), [coverCandidates]);
  const coverUri = coverCandidates[coverIndex] || "";

  const openAddPlayers = useCallback(() => {
    router.push({
      pathname: "/court-booking-add-players",
      params: {
        bookingId,
        sport: sportTitle,
        timeRange,
        dateDisplay,
        venueName,
        courtName,
        ticketCode,
      },
    });
  }, [bookingId, sportTitle, timeRange, dateDisplay, venueName, courtName, ticketCode, router]);

  const handlePublishPublicPost = useCallback(async () => {
    const count = parseInt(String(postPlayersCount || "").replace(/\D/g, ""), 10);
    if (!booking || playEnded(booking)) {
      Alert.alert("Slot is over", "This game has already ended, so it can't be posted.");
      return;
    }
    if (!count || count < 1) {
      Alert.alert("No. of Players", "Please enter how many players you need (at least 1).");
      return;
    }
    setPostingGame(true);
    try {
      const content = buildCourtGamePostContent({
        sport: sportTitle,
        venueName,
        courtName,
        dateDisplay,
        timeRange,
        playersGoing: players.length,
        playersNeeded: count,
        area: booking?.area || "",
        city: booking?.city || "",
        description: postDescription,
        endsAtMs: slotEndMs,
        bookingRef: bookingId,
      });
      const res = await createCommunityPostAPI({
        content,
        authorName: hostName,
        authorAvatar: hostAvatarUri,
        allowComments: true,
      });
      const newPostId = String(
        res?.data?._id || res?._id || res?.data?.id || res?.id || "",
      );
      await writeCourtBookingPostState(bookingId, {
        postId: newPostId,
        playersNeeded: count,
        description: String(postDescription || "").trim(),
        postedAt: Date.now(),
        isPrivate: false,
        matchFull: false,
      });
      setPostedGame(true);
      setIsPrivate(false);
      Alert.alert("Posted!", "Your court game is now live in the Posts feed.", [
        { text: "View in Posts", onPress: () => router.push("/(tabs)/posts") },
        { text: "OK" },
      ]);
    } catch (err) {
      Alert.alert("Could not post", err?.message || "Please try again.");
    } finally {
      setPostingGame(false);
    }
  }, [
    booking,
    slotEndMs,
    postPlayersCount,
    postDescription,
    sportTitle,
    venueName,
    courtName,
    dateDisplay,
    timeRange,
    hostName,
    hostAvatarUri,
    players.length,
    bookingId,
    router,
  ]);

  const applyPostPrivacy = useCallback(
    async (nextIsPrivate) => {
      if (switchingVisibility) return;
      setSwitchingVisibility(true);
      try {
        const { state, postGone } = await updateCourtBookingPostVisibility(bookingId, {
          isPrivate: nextIsPrivate,
        });
        setIsPrivate(nextIsPrivate);
        setMatchFull(!!state.matchFull);
        if (postGone) setPostedGame(false);
      } catch (err) {
        Alert.alert("Could not update post", err?.message || "Please try again.");
      } finally {
        setSwitchingVisibility(false);
      }
    },
    [switchingVisibility, bookingId],
  );

  const handleSelectPrivacy = useCallback(
    (nextIsPrivate) => {
      if (switchingVisibility || nextIsPrivate === isPrivate) return;
      if (!postedGame) {
        setIsPrivate(nextIsPrivate);
        return;
      }
      if (nextIsPrivate) {
        Alert.alert(
          "Switch to Private?",
          "Your game will be hidden from the Posts feed so other players can't join. Switch back to Public & Post any time to show it again.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Switch to Private", onPress: () => applyPostPrivacy(true) },
          ],
        );
        return;
      }
      applyPostPrivacy(false);
    },
    [switchingVisibility, isPrivate, postedGame, applyPostPrivacy],
  );

  const openCourtDetails = useCallback(() => {
    const venueId = String(booking?.venueId || "").trim();
    router.push({
      pathname: "/courts",
      params: venueId ? { venueId } : {},
    });
  }, [booking?.venueId, router]);

  const handleAddToCalendar = useCallback(() => {
    setMenuOpen(false);
    if (!booking) return;
    const startMs = playMoment(booking, booking.startMin, { field: "start" });
    const endMs = playMoment(booking, booking.endMin, { field: "end" });
    const fmt = (ms) =>
      new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const title = encodeURIComponent(`${sportTitle} at ${venueName}`);
    const details = encodeURIComponent(
      [ticketCode ? `Booking ID: ${ticketCode}` : "", courtName].filter(Boolean).join(" • "),
    );
    const location = encodeURIComponent(
      [venueName, booking.area, booking.city].filter(Boolean).join(", "),
    );
    const dates = startMs && endMs ? `&dates=${fmt(startMs)}/${fmt(endMs)}` : "";
    const url = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}${dates}&details=${details}&location=${location}`;
    Linking.openURL(url).catch(() =>
      Alert.alert("Calendar", "Could not open calendar on this device."),
    );
  }, [booking, sportTitle, venueName, ticketCode, courtName]);

  const handleToggleMute = useCallback(() => {
    setMenuOpen(false);
    setMuted((prev) => {
      const next = !prev;
      Alert.alert(
        next ? "Notifications muted" : "Notifications unmuted",
        next
          ? "You won't receive reminders for this court game."
          : "You'll receive reminders for this court game.",
      );
      return next;
    });
  }, []);

  const handleEditGameDetails = useCallback(() => {
    setMenuOpen(false);
    Alert.alert(
      "Edit Game Details",
      "You can reschedule your slot or manage booking details from your ticket.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Open Ticket", onPress: () => setTicketOpen(true) },
      ],
    );
  }, []);

  const handleShare = useCallback(() => {
    if (!booking) return;
    const lines = [
      `${sportTitle} at ${venueName}`,
      `${timeRange} • ${dateDisplay}`,
      ticketCode ? `Booking ID: ${ticketCode} • ${courtName}` : courtName,
    ];
    Share.share({ message: lines.join("\n") }).catch(() => {});
  }, [booking, sportTitle, venueName, timeRange, dateDisplay, ticketCode, courtName]);

  const cardBg = isDark ? "#1C1C1E" : "#FFFFFF";
  const cardBorder = isDark ? "#2C2C2E" : "#E5E7EB";
  const pageBg = isDark ? T.bg : "#F3F4F6";
  const textPrimary = isDark ? "#F5F5F7" : "#111827";
  const textMuted = isDark ? "#A1A1AA" : "#6B7280";

  return (
    <View style={[S.root, { backgroundColor: pageBg }]}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      <View style={[S.header, { paddingTop: insets.top + 8, height: headerHeight }]}>
        <ExpoImage
          key={coverUri || "fallback"}
          source={coverUri ? { uri: coverUri } : COURT_FALLBACK_IMAGE}
          style={[S.headerImage, { width: screenWidth, height: headerHeight }]}
          contentFit="cover"
          contentPosition="center"
          cachePolicy="memory-disk"
          transition={200}
          onError={() => setCoverIndex((i) => i + 1)}
        />
        <LinearGradient
          colors={["rgba(0,0,0,0.45)", "rgba(0,0,0,0.05)", "rgba(0,0,0,0.7)"]}
          locations={[0, 0.45, 1]}
          style={[S.headerImage, { width: screenWidth, height: headerHeight }]}
        />
        <View style={S.topBar}>
          <TouchableOpacity
            onPress={() => router.back()}
            hitSlop={10}
            style={S.iconBtn}
            activeOpacity={0.75}
          >
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={S.topRight}>
            <TouchableOpacity
              onPress={handleShare}
              hitSlop={10}
              style={S.iconBtn}
              activeOpacity={0.75}
            >
              <Ionicons name="share-social-outline" size={22} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setMenuOpen(true)}
              hitSlop={10}
              style={S.iconBtn}
              activeOpacity={0.75}
            >
              <Ionicons name="ellipsis-vertical" size={21} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={{ flex: 1 }} />

        <Text style={S.sportTitle} numberOfLines={1}>
          {sportTitle}
        </Text>

        <View style={S.headerMetaRow}>
          <Text style={S.headerMetaText} numberOfLines={1}>
            {[timeRange, dateDisplay].filter(Boolean).join("  •  ")}
          </Text>
          {paidRupees > 0 ? (
            <Text style={S.headerPrice}>₹{paidRupees.toLocaleString("en-IN")}</Text>
          ) : null}
        </View>
      </View>

      {loading ? (
        <View style={S.loadingWrap}>
          <ActivityIndicator size="large" color={ACCENT_GREEN} />
        </View>
      ) : !booking ? (
        <View style={S.loadingWrap}>
          <Text style={[S.emptyText, { color: textMuted }]}>
            Booking details could not be loaded.
          </Text>
          <TouchableOpacity
            onPress={() => router.replace("/bookings")}
            style={S.fallbackBtn}
            activeOpacity={0.85}
          >
            <Text style={S.fallbackBtnText}>Open My Bookings</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[S.scrollContent, { paddingBottom: insets.bottom + 96 }]}
          showsVerticalScrollIndicator={false}
        >
          {/* Venue & Manage Booking Card */}
          <View style={[S.card, S.overlapCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={S.venueRow}>
              <View style={S.venueInfo}>
                <Pressable onPress={openCourtDetails} style={S.venueNameRow}>
                  <Ionicons name="location" size={18} color={ACCENT_GREEN} />
                  <Text
                    style={[S.venueName, { color: textPrimary }]}
                    numberOfLines={2}
                  >
                    {venueName}
                  </Text>
                </Pressable>
                <Text style={S.bookedLine} numberOfLines={2}>
                  {isJoinedGuest
                    ? `Joined • ${courtName}`
                    : ticketCode
                      ? `Booked ${ticketCode} • ${courtName}`
                      : `Booked • ${courtName}`}
                </Text>
              </View>

              {!isJoinedGuest ? (
                <TouchableOpacity
                  onPress={() => setTicketOpen(true)}
                  style={S.viewTicketBtn}
                  activeOpacity={0.85}
                  disabled={!booking?.ticket}
                >
                  <Ionicons name="qr-code-outline" size={15} color="#111827" />
                  <Text style={S.viewTicketText}>View Ticket</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {/* Players Card */}
          <View style={[S.card, S.playersCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={S.playersHeader}>
              <View style={S.playersTitleRow}>
                <Text style={[S.playersTitle, { color: textPrimary }]}>Players</Text>
                <View style={S.countPill}>
                  <Text style={S.countPillText}>
                    {players.length} {players.length === 1 ? "player" : "players"}
                  </Text>
                </View>
              </View>

              {!isJoinedGuest ? (
                <View style={[S.privacyTrack, { backgroundColor: isDark ? "#2C2C2E" : "#F3F4F6" }]}>
                  {[
                    { id: true, icon: "lock-closed", label: "Private" },
                    { id: false, icon: "globe-outline", label: "Public & Post" },
                  ].map((opt) => {
                    const active = isPrivate === opt.id;
                    return (
                      <Pressable
                        key={opt.label}
                        onPress={() => handleSelectPrivacy(opt.id)}
                        style={[
                          S.privacyChip,
                          active && {
                            backgroundColor: isDark ? "#3A3A3C" : "#FFFFFF",
                            shadowOpacity: 0.12,
                            elevation: 2,
                          },
                        ]}
                      >
                        <Ionicons name={opt.icon} size={12} color={active ? ACCENT_GREEN : textMuted} />
                        <Text style={[S.privacyChipText, { color: active ? textPrimary : textMuted }]}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>

            {!isJoinedGuest ? (
              <Text style={[S.privacyHint, { color: textMuted }]}>
                {isPrivate
                  ? "Only players you invite can join this game."
                  : canPostGame
                    ? "Share this game on the Posts feed so nearby players can join. The post is removed automatically when the slot ends."
                    : "This slot is over, so it can no longer be posted. Posts for this game are removed from the feed."}
              </Text>
            ) : null}

            {!isJoinedGuest && !isPrivate && canPostGame ? (
              <View
                style={[
                  S.publicPostBox,
                  {
                    backgroundColor: isDark ? "#232326" : "#F9FAFB",
                    borderColor: cardBorder,
                  },
                ]}
              >
                {postedGame ? (
                  <>
                    <View style={S.publicFieldRow}>
                      <Text style={[S.publicLabel, { color: textMuted }]}>Players Needed</Text>
                      <Text style={[S.publicLabel, { color: textPrimary }]}>
                        {postPlayersCount || "1"}
                      </Text>
                    </View>
                    {String(postDescription || "").trim() ? (
                      <Text
                        style={{
                          fontSize: 13,
                          lineHeight: 18,
                          color: textPrimary,
                          fontFamily: fonts.regular,
                          marginTop: 8,
                        }}
                      >
                        {String(postDescription).trim()}
                      </Text>
                    ) : null}
                    {matchFull ? (
                      <View style={S.postedRow}>
                        <View style={[S.postedPill, S.matchFullPill]}>
                          <Ionicons name="people" size={16} color="#F59E0B" />
                          <Text style={[S.postedPillText, { color: "#B45309" }]}>Match is full</Text>
                        </View>
                      </View>
                    ) : (
                      <View style={S.postedRow}>
                        <View style={S.postedPill}>
                          <Ionicons name="checkmark-circle" size={16} color={ACCENT_GREEN} />
                          <Text style={S.postedPillText}>Posted to feed</Text>
                        </View>
                        <TouchableOpacity
                          onPress={() => router.push("/(tabs)/posts")}
                          activeOpacity={0.85}
                          style={S.viewPostBtn}
                        >
                          <Text style={S.viewPostBtnText}>View in Posts</Text>
                          <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
                        </TouchableOpacity>
                      </View>
                    )}
                  </>
                ) : matchFull ? (
                  <View style={S.postedRow}>
                    <View style={[S.postedPill, S.matchFullPill]}>
                      <Ionicons name="people" size={16} color="#F59E0B" />
                      <Text style={[S.postedPillText, { color: "#B45309" }]}>Match is full</Text>
                    </View>
                  </View>
                ) : (
                  <>
                    <View style={S.publicFieldRow}>
                      <Text style={[S.publicLabel, { color: textPrimary }]}>No. of Players</Text>
                      <TextInput
                        value={postPlayersCount}
                        onChangeText={(v) => setPostPlayersCount(v.replace(/[^0-9]/g, ""))}
                        keyboardType="number-pad"
                        maxLength={3}
                        placeholder="e.g. 2"
                        placeholderTextColor={textMuted}
                        style={[
                          S.publicCountInput,
                          {
                            backgroundColor: cardBg,
                            borderColor: cardBorder,
                            color: textPrimary,
                          },
                        ]}
                      />
                    </View>

                    <Text style={[S.publicLabel, { color: textPrimary, marginTop: 10 }]}>
                      Description
                    </Text>
                    <TextInput
                      value={postDescription}
                      onChangeText={setPostDescription}
                      placeholder="Skill level, equipment, or anything players should know..."
                      placeholderTextColor={textMuted}
                      multiline
                      numberOfLines={3}
                      textAlignVertical="top"
                      style={[
                        S.publicDescInput,
                        {
                          backgroundColor: cardBg,
                          borderColor: cardBorder,
                          color: textPrimary,
                        },
                      ]}
                    />

                    <TouchableOpacity
                      onPress={handlePublishPublicPost}
                      disabled={postingGame}
                      activeOpacity={0.85}
                      style={[S.publishBtn, postingGame && { opacity: 0.7 }]}
                    >
                      {postingGame ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <>
                          <Ionicons name="megaphone-outline" size={16} color="#FFFFFF" />
                          <Text style={S.publishBtnText}>POST TO FEED</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </>
                )}
              </View>
            ) : null}

            {/* Host */}
            <View style={S.hostRow}>
              <View style={S.avatarWrap}>
                <LinearGradient
                  colors={["#9AEA62", "#00B665"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={S.avatarRing}
                >
                  <View style={[S.avatarInner, { backgroundColor: isDark ? "#1F2A24" : "#F0FDF4" }]}>
                    <ExpoImage
                      source={hostAvatarUri ? { uri: hostAvatarUri } : DEFAULT_PROFILE_IMAGE}
                      style={S.avatarPhoto}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                    />
                  </View>
                </LinearGradient>
                <View style={[S.crownBadge, { borderColor: cardBg }]}>
                  <Ionicons name="star" size={10} color="#FFFFFF" />
                </View>
              </View>

              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={S.hostNameRow}>
                  <Text style={[S.playerName, { color: textPrimary }]} numberOfLines={1}>
                    {hostName}
                  </Text>
                  <View style={S.hostBadge}>
                    <Text style={S.hostBadgeText}>HOST</Text>
                  </View>
                </View>
                <View style={S.hostMetaRow}>
                  <View style={[S.skillPill, { borderColor: cardBorder }]}>
                    <Ionicons name="trophy-outline" size={11} color={textMuted} />
                    <Text style={[S.skillPillText, { color: textMuted }]}>NO SKILL</Text>
                  </View>
                  <View style={[S.skillPill, { borderColor: cardBorder }]}>
                    <Ionicons name="checkmark-circle" size={11} color={ACCENT_GREEN} />
                    <Text style={[S.skillPillText, { color: textMuted }]}>BOOKED COURT</Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Invited players (no fixed limit) */}
            {invitedPlayers.length ? (
              <View style={S.invitedList}>
                {invitedPlayers.map((p) => (
                  <View key={`invite-row-${p.id}`} style={S.invitedRow}>
                    <ExpoImage
                      source={p.imageUri ? { uri: p.imageUri } : DEFAULT_PROFILE_IMAGE}
                      style={S.invitedAvatar}
                      contentFit="cover"
                    />
                    <Text style={[S.invitedName, { color: textPrimary }]} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <View style={[S.skillPill, { borderColor: cardBorder }]}>
                      <Text style={[S.skillPillText, { color: textMuted }]}>INVITED</Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={[S.divider, { backgroundColor: cardBorder }]} />

            {/* Co-host */}
            {!isJoinedGuest ? (
              <TouchableOpacity onPress={handleShare} activeOpacity={0.8} style={S.coHostRow}>
                <View style={[S.coHostIconWrap, { backgroundColor: isDark ? "#1F2A24" : "#F7FEE7" }]}>
                  <ExpoImage source={PLAYER_ICONS.cohost} style={S.coHostImg} contentFit="contain" />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[S.coHostText, { color: textPrimary }]}>Add Co-Host</Text>
                  <Text style={[S.coHostSub, { color: textMuted }]}>
                    Share hosting duties and manage players together
                  </Text>
                </View>
                <View style={[S.chevronCircle, { backgroundColor: isDark ? "#2C2C2E" : "#F3F4F6" }]}>
                  <Ionicons name="chevron-forward" size={16} color={textPrimary} />
                </View>
              </TouchableOpacity>
            ) : null}

            {/* Actions */}
            <View style={S.actionsRow}>
              {[
                ...(!isJoinedGuest
                  ? [
                      { key: "add", label: "Add", iconName: "person-add-outline", onPress: openAddPlayers },
                      {
                        key: "manage",
                        label: "Manage",
                        iconName: "settings-outline",
                        onPress: () =>
                          router.push({
                            pathname: "/court-booking-manage",
                            params: {
                              bookingId,
                              sport: sportTitle,
                              timeRange,
                              dateDisplay,
                              venueName,
                              courtName,
                              ticketCode,
                            },
                          }),
                      },
                    ]
                  : []),
                { key: "players", label: "Players", iconName: "people-outline", onPress: () => setPlayersOpen(true) },
                ...(isJoinedGuest && guestPostId
                  ? [
                      {
                        key: "retire",
                        label: "Retire",
                        iconName: "exit-outline",
                        danger: true,
                        onPress: () => setRetireOpen(true),
                      },
                    ]
                  : []),
              ].map((action) => (
                <TouchableOpacity
                  key={action.key}
                  onPress={action.onPress}
                  activeOpacity={0.85}
                  style={[
                    S.actionTile,
                    {
                      backgroundColor: isDark ? "#232326" : "#F9FAFB",
                      borderColor: cardBorder,
                    },
                  ]}
                >
                  <Ionicons
                    name={action.iconName}
                    size={26}
                    color={action.danger ? "#EF4444" : isDark ? "#A1A1AA" : "#4B5563"}
                  />
                  <Text
                    style={[S.actionLabel, { color: action.danger ? "#EF4444" : textPrimary }]}
                  >
                    {action.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Add Expense Card */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => router.push("/tricount")}
            style={[S.card, S.expenseRow, { backgroundColor: cardBg, borderColor: cardBorder }]}
          >
            <View style={[S.expenseIconWrap, { backgroundColor: isDark ? "#2E2514" : "#FEF3C7" }]}>
              <Ionicons name="git-branch-outline" size={22} color="#D97706" />
            </View>
            <View style={S.expenseBody}>
              <Text style={[S.cardTitle, { color: textPrimary }]}>Add Expense</Text>
              <Text style={[S.cardSub, { color: textMuted }]}>
                Start adding your expenses to split cost among players
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={textMuted} />
          </TouchableOpacity>

          {/* Activity Status Card */}
          <View style={[S.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={S.activityTop}>
              <View style={S.flameCircle}>
                <Ionicons name="flame" size={28} color="#EA580C" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[S.cardTitle, { color: textPrimary }]}>
                  {phase === "active"
                    ? "Activity is live"
                    : phase === "completed"
                      ? "Activity completed"
                      : "Activity is about to begin"}
                </Text>
                <Text style={[S.cardSub, { color: textMuted }]}>
                  {phase === "active"
                    ? "Your court slot is in progress. Show your ticket at the venue."
                    : phase === "completed"
                      ? "This court session has ended."
                      : "We will start tracking once the activity starts"}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              disabled={phase === "upcoming"}
              onPress={() => setTicketOpen(true)}
              activeOpacity={0.85}
              style={[
                S.statusBtn,
                phase === "active"
                  ? { backgroundColor: ACCENT_GREEN }
                  : { backgroundColor: isDark ? "#2C2C2E" : "#E5E7EB" },
              ]}
            >
              <Text
                style={[
                  S.statusBtnText,
                  phase === "active"
                    ? { color: "#FFFFFF" }
                    : { color: isDark ? "#71717A" : "#9CA3AF" },
                ]}
              >
                {phase === "active"
                  ? "SHOW CHECK-IN PASS"
                  : phase === "completed"
                    ? "SESSION COMPLETED"
                    : "WAITING TO START"}
              </Text>
            </TouchableOpacity>
          </View>

          <GameStatsCard
            booking={booking}
            bookingId={bookingId || String(booking.id || booking.publicId || "")}
            isDark={isDark}
            cardBg={cardBg}
            cardBorder={cardBorder}
            textPrimary={textPrimary}
            textMuted={textMuted}
          />
        </ScrollView>
      )}

      {/* Floating Chat Button */}
      {booking ? (
        <TouchableOpacity
          onPress={() =>
            router.push({
              pathname: "/court-booking-chat",
              params: {
                bookingId: bookingId || String(booking?.id || booking?.publicId || ""),
                sport: sportTitle,
                venueName,
                timeRange,
                dateDisplay,
                courtName,
              },
            })
          }
          activeOpacity={0.88}
          style={[
            S.chatFab,
            { bottom: Math.max(insets.bottom, 16) + 10 },
          ]}
        >
          <Ionicons name="chatbubble-ellipses" size={24} color="#FFFFFF" />
        </TouchableOpacity>
      ) : null}

      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
        statusBarTranslucent
      >
        <Pressable style={S.menuBackdrop} onPress={() => setMenuOpen(false)}>
          <View
            style={[
              S.menuCard,
              {
                top: insets.top + 52,
                backgroundColor: cardBg,
                borderColor: cardBorder,
              },
            ]}
          >
            <TouchableOpacity
              onPress={handleAddToCalendar}
              activeOpacity={0.75}
              style={[S.menuItem, { borderBottomColor: cardBorder }]}
            >
              <Ionicons name="calendar-outline" size={19} color={textPrimary} />
              <Text style={[S.menuItemText, { color: textPrimary }]}>Add to Calendar</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleToggleMute}
              activeOpacity={0.75}
              style={[S.menuItem, { borderBottomColor: cardBorder }]}
            >
              <Ionicons
                name={muted ? "notifications-outline" : "notifications-off-outline"}
                size={19}
                color={textPrimary}
              />
              <Text style={[S.menuItemText, { color: textPrimary }]}>
                {muted ? "Unmute Notifications" : "Mute Notifications"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleEditGameDetails}
              activeOpacity={0.75}
              style={[S.menuItem, { borderBottomWidth: 0 }]}
            >
              <Ionicons name="create-outline" size={19} color={textPrimary} />
              <Text style={[S.menuItemText, { color: textPrimary }]}>Edit Game Details</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>

      <Modal
        visible={playersOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPlayersOpen(false)}
        statusBarTranslucent
      >
        <Pressable style={S.sheetBackdrop} onPress={() => setPlayersOpen(false)} />
        <View
          style={[
            S.sheet,
            { backgroundColor: cardBg, paddingBottom: Math.max(insets.bottom, 16) + 8 },
          ]}
        >
          <View style={[S.sheetHandle, { backgroundColor: cardBorder }]} />
          <View style={S.sheetHeader}>
            <View
              style={[
                S.sheetHeroImg,
                {
                  backgroundColor: isDark ? "#232326" : "#F3F4F6",
                  borderRadius: 14,
                  alignItems: "center",
                  justifyContent: "center",
                },
              ]}
            >
              <Ionicons name="people-outline" size={26} color={isDark ? "#A1A1AA" : "#4B5563"} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[S.sheetTitle, { color: textPrimary }]}>Players</Text>
              <Text style={[S.coHostSub, { color: textMuted }]}>
                {players.length} {players.length === 1 ? "player" : "players"} joined
              </Text>
            </View>
          </View>

          {players.map((p) => (
            <View key={p.id} style={[S.sheetRow, { borderBottomColor: cardBorder }]}>
              <View style={[S.sheetAvatar, { backgroundColor: isDark ? "#1F2A24" : "#F0FDF4" }]}>
                <ExpoImage
                  source={p.avatarUri ? { uri: p.avatarUri } : DEFAULT_PROFILE_IMAGE}
                  style={S.sheetAvatarPhoto}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                />
              </View>
              <Text style={[S.playerName, { color: textPrimary, flex: 1 }]} numberOfLines={1}>
                {p.name}
              </Text>
              <View style={S.hostBadge}>
                <Text style={S.hostBadgeText}>{p.role.toUpperCase()}</Text>
              </View>
            </View>
          ))}

          {!isJoinedGuest ? (
            <TouchableOpacity
              onPress={() => {
                setPlayersOpen(false);
                openAddPlayers();
              }}
              activeOpacity={0.88}
              style={[S.bottomCta, { marginTop: 18 }]}
            >
              <Text style={S.bottomCtaText}>INVITE PLAYERS</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </Modal>

      <Modal
        visible={Boolean(ticketOpen && booking?.ticket)}
        animationType="slide"
        onRequestClose={handleCloseTicket}
        statusBarTranslucent
      >
        {booking?.ticket ? (
          <CourtsAuthProvider>
            <PlayTicketScreen bookings={[booking]} onClose={handleCloseTicket} />
          </CourtsAuthProvider>
        ) : null}
      </Modal>

      <Modal
        visible={retireOpen}
        transparent
        animationType="slide"
        onRequestClose={closeRetire}
        statusBarTranslucent
      >
        <Pressable style={S.sheetBackdrop} onPress={closeRetire} />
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
          <Text style={[S.sheetTitle, { color: textPrimary }]}>Retire from this game?</Text>
          <Text style={[S.coHostSub, { color: textMuted, marginTop: 6 }]}>
            {`${hostName} will see that you've left. Adding a reason is optional.`}
          </Text>
          <TextInput
            value={retireNote}
            onChangeText={setRetireNote}
            placeholder="Reason (optional)"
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
              onPress={closeRetire}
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

export default function CourtBookingScreen() {
  return <CourtBookingBody />;
}

const S = StyleSheet.create({
  root: { flex: 1 },
  header: {
    backgroundColor: HEADER_BG,
    paddingHorizontal: 16,
    paddingBottom: 22,
    overflow: "hidden",
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  headerImage: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  iconBtn: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
  },
  topRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  viewTicketBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#9AEA62",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  viewTicketText: {
    fontSize: 12,
    fontFamily: fonts.bold,
    color: "#111827",
  },
  sportTitle: {
    fontSize: 30,
    fontFamily: fonts.oswaldBold,
    color: "#FFFFFF",
    letterSpacing: 0.3,
    textShadowColor: "rgba(0,0,0,0.45)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  headerMetaRow: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  headerMetaText: {
    flex: 1,
    fontSize: 13,
    fontFamily: fonts.semiBold,
    color: "rgba(255,255,255,0.88)",
  },
  headerPrice: {
    fontSize: 13,
    fontFamily: fonts.bold,
    color: "#9AEA62",
  },
  loadingWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  emptyText: {
    fontSize: 14,
    fontFamily: fonts.semiBold,
    textAlign: "center",
  },
  fallbackBtn: {
    backgroundColor: ACCENT_GREEN,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  fallbackBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontFamily: fonts.bold,
  },
  invitedList: { gap: 10, marginTop: 12 },
  invitedRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  invitedAvatar: { width: 36, height: 36, borderRadius: 18 },
  invitedName: { flex: 1, fontSize: 14, fontFamily: fonts.semiBold },
  publicPostBox: {
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  publicFieldRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  publicLabel: { fontSize: 12, fontFamily: fonts.bold },
  publicCountInput: {
    width: 84,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    textAlign: "center",
    fontSize: 14,
    fontFamily: fonts.bold,
  },
  publicDescInput: {
    marginTop: 6,
    minHeight: 74,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontFamily: fonts.regular,
  },
  publishBtn: {
    marginTop: 12,
    backgroundColor: ACCENT_GREEN,
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  publishBtnText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontFamily: fonts.extraBold,
    letterSpacing: 0.4,
  },
  postedRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  postedPill: { flexDirection: "row", alignItems: "center", gap: 6 },
  postedPillText: { color: ACCENT_GREEN, fontSize: 13, fontFamily: fonts.bold },
  matchFullPill: {
    backgroundColor: "rgba(245,158,11,0.12)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  viewPostBtn: {
    backgroundColor: HEADER_BG,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  viewPostBtnText: { color: "#FFFFFF", fontSize: 12, fontFamily: fonts.bold },
  scrollContent: {
    paddingHorizontal: 14,
    gap: 14,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 15,
    shadowColor: "#0F172A",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  overlapCard: {
    marginTop: 14,
  },
  venueRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  venueInfo: {
    flex: 1,
    minWidth: 0,
  },
  venueNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  venueName: {
    flex: 1,
    fontSize: 14,
    fontFamily: fonts.bold,
    textDecorationLine: "underline",
  },
  bookedLine: {
    marginTop: 5,
    fontSize: 12,
    fontFamily: fonts.semiBold,
    color: ACCENT_GREEN,
  },
  manageBtn: {
    borderWidth: 1.2,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  manageBtnText: {
    fontSize: 11,
    fontFamily: fonts.bold,
    textAlign: "center",
    lineHeight: 14,
  },
  expenseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  expenseIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  expenseBody: {
    flex: 1,
    minWidth: 0,
  },
  cardTitle: {
    fontSize: 17,
    fontFamily: fonts.oswaldBold,
    letterSpacing: 0.2,
  },
  cardSub: {
    marginTop: 3,
    fontSize: 12,
    fontFamily: fonts.regular,
    lineHeight: 17,
  },
  activityTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  flameCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#FEF08A",
    alignItems: "center",
    justifyContent: "center",
  },
  statusBtn: {
    marginTop: 14,
    height: 42,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  statusBtnText: {
    fontSize: 13,
    fontFamily: fonts.bold,
    letterSpacing: 0.6,
  },
  playersCard: {
    borderRadius: 22,
    padding: 16,
  },
  playersHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  playersTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  playersTitle: {
    fontSize: 20,
    fontFamily: fonts.oswaldBold,
    letterSpacing: 0.2,
  },
  countPill: {
    backgroundColor: "#9AEA62",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  countPillText: {
    fontSize: 12,
    fontFamily: fonts.bold,
    color: "#111827",
  },
  privacyTrack: {
    flexDirection: "row",
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  privacyChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    shadowColor: "#000",
    shadowOpacity: 0,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  privacyChipText: {
    fontSize: 11,
    fontFamily: fonts.bold,
  },
  privacyHint: {
    marginTop: 6,
    fontSize: 12,
    fontFamily: fonts.regular,
  },
  hostRow: {
    marginTop: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatarWrap: {
    width: 62,
    height: 62,
  },
  avatarRing: {
    width: 62,
    height: 62,
    borderRadius: 31,
    padding: 2.5,
  },
  avatarInner: {
    flex: 1,
    borderRadius: 30,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  avatarImg: {
    width: 54,
    height: 54,
  },
  avatarPhoto: {
    width: "100%",
    height: "100%",
  },
  crownBadge: {
    position: "absolute",
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#F59E0B",
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  hostNameRow: {
    flexDirection: "row",
    alignItems: "center",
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
    color: "#9AEA62",
  },
  hostMetaRow: {
    marginTop: 7,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  skillPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  skillPillText: {
    fontSize: 10,
    fontFamily: fonts.semiBold,
    letterSpacing: 0.4,
  },
  slotsRow: {
    marginTop: 16,
    flexDirection: "row",
    gap: 14,
  },
  slotItem: {
    alignItems: "center",
    gap: 4,
  },
  slotCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  slotText: {
    fontSize: 10,
    fontFamily: fonts.semiBold,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginTop: 16,
  },
  coHostRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingTop: 14,
  },
  coHostIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  coHostImg: {
    width: 36,
    height: 36,
  },
  coHostText: {
    fontSize: 14,
    fontFamily: fonts.bold,
  },
  coHostSub: {
    marginTop: 2,
    fontSize: 11,
    fontFamily: fonts.regular,
  },
  chevronCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  actionsRow: {
    marginTop: 16,
    flexDirection: "row",
    gap: 10,
  },
  actionTile: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: "center",
    gap: 6,
  },
  actionImg: {
    width: 52,
    height: 52,
  },
  actionLabel: {
    fontSize: 12,
    fontFamily: fonts.bold,
  },
  menuBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.22)",
  },
  menuCard: {
    position: "absolute",
    right: 14,
    width: 224,
    borderRadius: 14,
    borderWidth: 1,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  menuItemText: {
    fontSize: 14,
    fontFamily: fonts.semiBold,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 42,
    height: 5,
    borderRadius: 3,
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 8,
  },
  sheetHeroImg: {
    width: 72,
    height: 72,
  },
  sheetTitle: {
    fontSize: 21,
    fontFamily: fonts.oswaldBold,
    letterSpacing: 0.2,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  sheetAvatarImg: {
    width: 38,
    height: 38,
  },
  sheetAvatarPhoto: {
    width: "100%",
    height: "100%",
  },
  chatFab: {
    position: "absolute",
    right: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: ACCENT_GREEN,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.24,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 8,
  },
  bottomCta: {
    height: 48,
    borderRadius: 10,
    backgroundColor: ACCENT_GREEN,
    alignItems: "center",
    justifyContent: "center",
  },
  bottomCtaText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontFamily: fonts.bold,
    letterSpacing: 0.8,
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
