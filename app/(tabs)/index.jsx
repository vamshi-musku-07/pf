import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import Loading from "@/components/Loading";
import { SPORTS_LIST, HOME_PICK_SPORT_ICONS, HOME_PICK_SPORT_ICONS_DARK } from "@/constants/sports";
import { showToast } from "@/context/ToastContext";
import { useVideoPlayer } from "expo-video";
import { useEffect, useRef, useState, useCallback } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  FlatList,
  Image,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Image as ExpoImage } from "expo-image";
import { Asset } from "expo-asset";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { useInvitations } from "@/hooks/useInvitations";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useRefresh } from "@/hooks/useRefresh";
import { acceptInvitationAPI } from "@/services/PlayerApi";
import { logoRequireMap } from "@/app/team/tabs/helpers";
import LottieView from "lottie-react-native";
import HomeUpcomingGamesSection from "@/components/HomeUpcomingGamesSection";
import HomeTournamentsSection from "@/components/HomeTournamentsSection";
import HomeHeroCardStack from "@/components/HomeHeroCardStack";
import HomeScrollingHeader from "@/components/HomeScrollingHeader";
import HomeHeroTopGradient from "@/components/HomeHeroTopGradient";
import { HERO_ACCENTS } from "@/constants/homeHeroAccents";
import { BACK_TO_HOME } from "@/lib/navigationBack";
import { useAppearance } from "@/context/AppearanceContext";
import { fonts } from "@/constants/typography";

const { width } = Dimensions.get("window");

/** Oswald for Home section headings; Manrope for body/UI. */
const FONT = {
  heading: fonts.oswaldBold,
  headingSemi: fonts.oswaldSemiBold,
  body: fonts.regular,
  bodyMedium: fonts.medium,
  bodySemi: fonts.semiBold,
  bodyBold: fonts.bold,
};

/** Lime accents + aside art for section titles (transparent PNGs). */
const HEADING_ACCENTS = {
  exploreUnderline: require("../../assets/images/home-heading-accents/underline-explore-bold.png"),
  sportUnderline: require("../../assets/images/home-heading-accents/underline-sport.png"),
};

const INVITES_EMPTY_ICON = require("../../assets/images/home-invitations-empty-3d.png");
const LIME = "#9AEA62";

const HOME_THEME = {
  light: {
    bg: "#f8f9fa",
    surface: "#FFFFFF",
    text: "#111827",
    textDim: "#64748B",
    textMuted: "#6B7280",
    headingLine: "#94A3B8",
    border: "#E5E7EB",
    inviteSubtitle: "#6b7280",
    emptyInvite: "#9ca3af",
    featureTitle: "#1F2937",
    exploreCardEnd: "#FFFFFF",
    refresh: "#000",
  },
  dark: {
    bg: "#121214",
    surface: "#1C1C1E",
    text: "#F5F5F7",
    textDim: "#A1A1AA",
    textMuted: "#71717A",
    headingLine: "#3F3F46",
    border: "#27272A",
    inviteSubtitle: "#A1A1AA",
    emptyInvite: "#71717A",
    featureTitle: "#F5F5F7",
    exploreCardEnd: "#1C1C1E",
    refresh: "#9AEA62",
  },
};

// Clay-style 3D icons for Pick a Sport (theme-specific scene art).
const sportsLight = SPORTS_LIST.map((s) => ({
  ...s,
  icon: HOME_PICK_SPORT_ICONS[s.name] || HOME_PICK_SPORT_ICONS.Football,
}));
const sportsDark = SPORTS_LIST.map((s) => ({
  ...s,
  icon: HOME_PICK_SPORT_ICONS_DARK[s.name] || HOME_PICK_SPORT_ICONS_DARK.Football,
}));
/** Same tile language as Courts “PLAY YOUR GAME” sport cards — one horizontal row. */
const EXPLORE_CARD = Math.round(width * 0.3);
const EXPLORE_ACTIONS = [
  {
    key: "splitBill",
    label: "Split Bill",
    pathname: "/tricount",
    hint: "Share expenses with your team",
    image: require("../../assets/images/explore-card-split-v4.jpg"),
  },
  {
    key: "events",
    label: "Events",
    pathname: "/events",
    hint: "Find and join local sports events",
    image: require("../../assets/images/explore-card-events-v2.jpg"),
  },
  {
    key: "courts",
    label: "Courts",
    pathname: "/courts",
    hint: "Find and book nearby sports courts",
    image: require("../../assets/images/explore-card-courts-v2.jpg"),
  },
  {
    key: "tournament",
    label: "Tournament",
    pathname: "/tournament",
    hint: "Organise and join tournaments",
    image: require("../../assets/images/explore-card-tournament-v8.jpg"),
  },
];
const buildSportColumns = (list) =>
  Array.from({ length: Math.ceil(list.length / 2) }, (_, index) =>
    list.slice(index * 2, index * 2 + 2),
  );

const HERO_CARDS = [
  {
    key: "defy",
    image: require("../../assets/images/home-hero-level-up-2027.jpg"),
  },
  {
    key: "create-team",
    image: require("../../assets/images/home-hero-create-team-2027.jpg"),
  },
  {
    key: "courts",
    image: require("../../assets/images/home-hero-book-courts.jpg"),
  },
  {
    key: "live",
    image: require("../../assets/images/home-hero-go-live.jpg"),
  },
];
const HERO_CARD_W = width - 32;
/** Match 1:1 hero art so top/bottom title text isn’t cropped. */
const HERO_CARD_H = HERO_CARD_W;
const HERO_STACK_PEEK = 16;

// Decode featured tiles ASAP so the horizontal row feels instant.
Asset.loadAsync([
  ...sportsLight.map((s) => s.icon),
  ...sportsDark.map((s) => s.icon),
  ...EXPLORE_ACTIONS.map((c) => c.image),
  ...Object.values(HEADING_ACCENTS),
  ...HERO_CARDS.map((c) => c.image),
  INVITES_EMPTY_ICON,
]).catch(() => {});

const resolveInvitationLogoSource = (teamLogo) => {
  if (!teamLogo || typeof teamLogo !== "string") return null;

  const mappedLogo = logoRequireMap[teamLogo];
  if (mappedLogo) return mappedLogo;

  if (/^https?:\/\//i.test(teamLogo)) {
    return { uri: teamLogo };
  }

  return null;
};

const formatCoachName = (coachName) => {
  if (typeof coachName !== "string") return "A Coach";
  const trimmedCoachName = coachName.trim();
  return trimmedCoachName || "A Coach";
};

const getInvitationSortTimestamp = (invitation) => {
  const timestamp = new Date(
    invitation?.sentAt || invitation?.acceptedAt || invitation?.expiresAt || 0
  ).getTime();

  return Number.isFinite(timestamp) ? timestamp : 0;
};

// ─── Styles ──────────────────────────────────────────────────────────────────
const S = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f8f9fa" },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 150 },
  heroWrap: {
    paddingHorizontal: 16,
    paddingTop: 18,
    backgroundColor: "transparent",
  },
  /** Explore + Pick a Sport — transparent so accent wash shows through */
  upperSections: {
    paddingHorizontal: 16,
    backgroundColor: "transparent",
  },
  container: {
    backgroundColor: "#f8f9fa",
    paddingHorizontal: 16,
    paddingTop: 8,
  },

  // Hero card
  hero: {
    width: "100%",
    height: 190,
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#111827",
    shadowColor: "#0b0b0b",
    shadowOpacity: 0.32,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: 22 },
    elevation: 24,
    overflow: "hidden",
  },
  heroSubtleBlob: {
    position: "absolute",
    bottom: -70,
    left: 100,
    width: 180,
    height: 180,
    borderRadius: 999,
    backgroundColor: "rgba(255,242,242,0.05)",
  },
  heroSlide: {
    width: HERO_CARD_W,
    height: HERO_CARD_H,
    borderRadius: 28,
    overflow: "hidden",
    justifyContent: "center",
    backgroundColor: "#111827",
  },
  heroCtaRow: {
    marginTop: 28,
    padding: 8,
    borderRadius: 20,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    backgroundColor: "#9AEA62",
    shadowColor: "#9AEA62",
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
    elevation: 7,
  },
  heroCtaText: { color: "#1f2937", fontFamily: FONT.bodyBold, fontSize: 15 },
  heroCtaBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#111827",
    shadowColor: "#000",
    shadowOpacity: 0.22,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 5 },
    elevation: 5,
  },
  heroLottie: { position: "absolute", right: -56, bottom: -28 },

  // Sport card
  sportsSection: { paddingTop: 22, paddingBottom: 16 },
  sportsHeadingRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 18,
    gap: 12,
  },
  sportsHeadingLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: "#94A3B8",
  },
  sportsHeadingText: {
    fontSize: 12,
    fontFamily: FONT.heading,
    letterSpacing: 1.4,
    color: "#64748B",
    textTransform: "uppercase",
  },
  sectionHeading: {
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  sectionHeadingMain: {
    flex: 1,
    minWidth: 0,
    paddingRight: 4,
  },
  sectionHeadingTitleBlock: {
    alignSelf: "flex-start",
  },
  sectionHeadingTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  sectionHeadingTitleAccessory: {
    marginTop: -2,
  },
  sectionHeadingTitle: {
    fontSize: 22,
    fontFamily: FONT.heading,
    letterSpacing: 0.2,
    lineHeight: 28,
  },
  sectionHeadingUnderline: {
    height: 16,
    marginTop: 2,
    marginLeft: 0,
  },
  sectionHeadingRule: {
    width: 28,
    height: 3,
    borderRadius: 999,
    backgroundColor: "#9AEA62",
    marginTop: 8,
  },
  sectionHeadingSubtitle: {
    marginTop: 6,
    fontSize: 13,
    fontFamily: FONT.bodySemi,
    lineHeight: 18,
  },
  sectionHeadingRight: {
    paddingTop: 0,
  },
  sectionHeadingPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  sectionHeadingPillText: {
    fontSize: 12,
    fontFamily: FONT.bodySemi,
  },
  sportsFadeWrapper: { position: "relative" },
  sportsFadeEdge: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: 48,
  },
  sportCardAnim: {},
  sportCardTouch: { alignItems: "center" },
  sportColumn: { gap: 8 },
  sportCard: {
    width: 108,
    height: 144,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E8E8EA",
  },
  sportNameBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
    paddingTop: 10,
    paddingBottom: 8,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  sportCardLabel: {
    fontSize: 12,
    color: "#111827",
    fontFamily: FONT.bodyBold,
    textAlign: "center",
    letterSpacing: 0.2,
  },
  sportIconImage: {
    width: "100%",
    height: "100%",
  },
  sportImageWrap: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#FFFFFF",
  },
  sportImageBlend: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 30,
  },

  // Invitations section
  inviteSection: { paddingTop: 20, paddingBottom: 20 },
  inviteHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  inviteTitle: { fontSize: 20, fontFamily: FONT.heading, color: "#111827" },
  inviteSubtitle: { fontSize: 12, fontFamily: FONT.body, color: "#6b7280", marginTop: 4 },
  viewAllBtn: {
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
  },
  viewAllText: { color: "#374151", fontFamily: FONT.bodySemi, fontSize: 12 },
  emptyInvite: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 22,
    paddingBottom: 20,
    paddingHorizontal: 20,
    borderRadius: 20,
    borderWidth: 1,
  },
  emptyInviteArt: {
    width: 108,
    height: 108,
    marginBottom: 4,
  },
  emptyInviteEyebrow: {
    marginTop: 4,
    fontSize: 11,
    letterSpacing: 1.3,
    fontFamily: FONT.bodySemi,
    textTransform: "uppercase",
  },
  emptyInviteTitle: {
    marginTop: 4,
    fontSize: 22,
    lineHeight: 28,
    fontFamily: FONT.heading,
    letterSpacing: 0.2,
    textAlign: "center",
  },
  emptyInviteBody: {
    marginTop: 8,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: FONT.body,
    textAlign: "center",
    maxWidth: 280,
  },
  emptyInviteBtn: {
    marginTop: 16,
    backgroundColor: LIME,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 18,
    minWidth: 180,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  emptyInviteBtnText: {
    fontFamily: FONT.bodyBold,
    fontSize: 14,
    color: "#111827",
  },

  // Invitation card
  inviteCard: {
    borderRadius: 10,
    padding: 18,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.05)",
    shadowColor: "#0f172a",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  inviteCardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
  },
  inviteIconBox: {
    padding: 12,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  inviteLogoBox: {
    width: 48,
    height: 48,
    borderRadius: 999,
    overflow: "hidden",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "rgba(17,24,39,0.08)",
    shadowColor: "#111827",
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  inviteLogoImage: { width: "100%", height: "100%" },
  inviteTitleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  inviteTeamName: { fontFamily: FONT.bodyBold, fontSize: 20, color: "#111827" },
  inviteSportText: { fontSize: 11, fontFamily: FONT.body, color: "#171818" },
  inviteCoachMeta: {
    maxWidth: 120,
    marginLeft: 8,
    alignItems: "flex-end",
    justifyContent: "flex-start",
  },
  inviteCoachLabel: {
    fontSize: 10,
    fontFamily: FONT.bodyBold,
    textTransform: "uppercase",
    color: "#475569",
    letterSpacing: 0.6,
  },
  inviteCoachName: {
    marginTop: 2,
    fontSize: 12,
    fontFamily: FONT.bodyBold,
    color: "#0f172a",
  },
  inviteActionBtn: {
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    backgroundColor: "#111827",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    shadowColor: "#111827",
    shadowOpacity: 0.26,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  inviteActionText: { color: "#ffffff", fontFamily: FONT.bodyBold, fontSize: 12 },

  // Explore — Courts “PLAY YOUR GAME” card style (one scrolling row)
  featureSection: { paddingTop: 18, paddingBottom: 4 },
  exploreRow: {
    gap: 10,
    paddingRight: 8,
  },
  exploreSportCard: {
    width: EXPLORE_CARD,
    height: EXPLORE_CARD,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#111111",
  },
  exploreSportImage: {
    width: "100%",
    height: "100%",
  },
});

/**
 * Home section title — left stack + optional right action (same rhythm as Invitations).
 */
function HomeSectionHeading({
  label,
  subtitle,
  underline,
  underlineWidth = 64,
  titleColor,
  subtitleColor,
  titleAccessory,
  right,
}) {
  return (
    <View style={S.sectionHeading}>
      <View style={S.sectionHeadingMain}>
        <View style={S.sectionHeadingTitleBlock}>
          <View style={S.sectionHeadingTitleRow}>
            <Text style={[S.sectionHeadingTitle, { color: titleColor }]}>{label}</Text>
            {titleAccessory ? (
              <View style={S.sectionHeadingTitleAccessory}>{titleAccessory}</View>
            ) : null}
          </View>
          {underline ? (
            <ExpoImage
              source={underline}
              style={[S.sectionHeadingUnderline, { width: underlineWidth }]}
              contentFit="contain"
              cachePolicy="memory-disk"
              transition={0}
            />
          ) : (
            <View style={S.sectionHeadingRule} />
          )}
        </View>
        {subtitle ? (
          <Text style={[S.sectionHeadingSubtitle, { color: subtitleColor }]}>{subtitle}</Text>
        ) : null}
      </View>
      {right ? <View style={S.sectionHeadingRight}>{right}</View> : null}
    </View>
  );
}

// ─── Invitations skeleton ────────────────────────────────────────────────────
function InvitationsSkeleton() {
  const pulse = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.4, duration: 750, useNativeDriver: true }),
      ])
    ).start();
  }, []);
  return (
    <View style={{ gap: 12 }}>
      {[0, 1].map((i) => (
        <Animated.View
          key={i}
          style={{
            opacity: pulse,
            backgroundColor: "#E5E7EB",
            borderRadius: 10,
            height: 110,
          }}
        />
      ))}
    </View>
  );
}

// FlatList perf defaults shared across all lists
const FLATLIST_PERF = {
  maxToRenderPerBatch: 8,
  updateCellsBatchingPeriod: 50,
  removeClippedSubviews: Platform.OS === "android",
  windowSize: 5,
};

// ─── Component ───────────────────────────────────────────────────────────────
const Index = () => {
  const [loading, setLoading] = useState(true);
  const [acceptingId, setAcceptingId] = useState(null);
  const router = useRouter();
  const { isSignedIn } = useBackendAuth();
  const { isDark } = useAppearance();
  const T = isDark ? HOME_THEME.dark : HOME_THEME.light;
  const sportColumns = buildSportColumns(isDark ? sportsDark : sportsLight);
  const { invitations, isLoading: invitationsLoading, fetchInvitations } = useInvitations();
  const upcomingRefreshRef = useRef(null);
  const handleUpcomingReady = useCallback(({ refresh }) => {
    upcomingRefreshRef.current = () => refresh({ force: true });
  }, []);
  const { refreshing, onRefresh } = useRefresh(async () => {
    await fetchInvitations({ force: true });
    await upcomingRefreshRef.current?.();
  });


  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;
  const scaleAnim = useRef(new Animated.Value(0.95)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
        easing: Easing.out(Easing.cubic),
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 800,
        useNativeDriver: true,
        easing: Easing.out(Easing.cubic),
      }),
      Animated.spring(scaleAnim, {
        toValue: 1,
        friction: 8,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start(() => setLoading(false));
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isSignedIn) fetchInvitations();
    }, [isSignedIn, fetchInvitations]),
  );

  const invitationCards = invitations
    .filter((inv) =>
      // Skip invitations where the team was deleted, player removed, or invitation is invalid
      !inv.teamDeleted &&
      !inv.isRemoved &&
      !inv.isRevoked &&
      !inv.isExpired &&
      inv.isActive !== false &&
      (inv.canAccept || inv.isAccepted)
    )
    .sort((left, right) => getInvitationSortTimestamp(right) - getInvitationSortTimestamp(left))
    .slice(0, 3)
    .map((inv) => ({
      id: inv.invitationId,
      team: inv.teamName || "Team Invitation",
      teamLogo: inv.teamLogo || inv.teamlogo || "",
      coachName: formatCoachName(inv.inviterName),
      sport: inv.sport || "",
      members: inv.season || "",
      icon:
        inv.sport === "Football"
          ? "football"
          : inv.sport === "Basketball"
            ? "basketball"
            : inv.sport === "Cricket"
              ? "tennisball"
              : "people",
      color:
        inv.sport === "Football"
          ? "#010911"
          : inv.sport === "Basketball"
            ? "#010911"
            : "#010911",
      isAccepted: inv.isAccepted,
      teamId: inv.teamId,
      invitationId: inv.invitationId,
      invitationToken: inv.token || inv.invitationToken,
      email: inv.email,
      season: inv.season,
      location: inv.location,
      playerRole: inv.playerRole,
      playerName: inv.playerName,
      playerPosition: inv.playerPosition,
      playerJerseyNumber: inv.playerJerseyNumber,
      expiresAt: inv.expiresAt,
    }));

  const handleViewInvitation = async (item) => {
    if (acceptingId) return;
    const teamId = item.teamId;

    if (item.isAccepted) {
      router.push({
        pathname: `/team/${teamId}`,
        params: { initialTab: "AVAILABILITY", backTo: "/(tabs)" },
      });
      return;
    }

    setAcceptingId(item.id);
    try {
      const result = await acceptInvitationAPI(
        item.invitationToken,
        item.email,
      );
      const resolvedTeamId = result?.data?.teamId || teamId;
      fetchInvitations({ force: true });
      router.push({
        pathname: `/team/${resolvedTeamId}`,
        params: { initialTab: "AVAILABILITY", backTo: "/(tabs)" },
      });
    } catch (err) {
      showToast(
        err.response?.data?.message ||
        err.message ||
        "Failed to accept invitation",
        "error",
      );
    } finally {
      setAcceptingId(null);
    }
  };

  const goToCreateTeam = useCallback(() => {
    router.push("/(tabs)/CreateTeam");
  }, [router]);

  const openCreateTeamWithSport = useCallback(
    (sportName) => {
      router.push({ pathname: "/(tabs)/CreateTeam", params: { sport: sportName } });
    },
    [router],
  );

  const animStyle = {
    opacity: fadeAnim,
    transform: [{ translateY: slideAnim }, { scale: scaleAnim }],
  };

  const renderSportCard = useCallback(
    ({ item }) => (
      <Animated.View style={animStyle}>
        <TouchableOpacity
          style={S.sportCardTouch}
          accessibilityLabel={`${item.name} sport`}
          accessibilityRole="button"
          accessibilityHint={`Create a ${item.name} team`}
          activeOpacity={0.85}
          onPress={() => openCreateTeamWithSport(item.name)}
        >
          <View
            style={[
              S.sportCard,
              {
                backgroundColor: isDark ? "#000000" : "#FFFFFF",
                borderColor: isDark ? "#2A2A2E" : "#E8E8EA",
              },
            ]}
          >
            <View
              style={[
                S.sportImageWrap,
                { backgroundColor: isDark ? "#000000" : "#FFFFFF" },
              ]}
            >
              <ExpoImage
                source={item.icon}
                style={S.sportIconImage}
                contentFit="cover"
                contentPosition="center"
                cachePolicy="memory-disk"
                recyclingKey={`pick-${item.name}-${isDark ? "d" : "l"}`}
                transition={0}
              />
            </View>
            {/* Name sits on a bar matching the image header color so it blends seamless */}
            <View
              style={[
                S.sportNameBar,
                { backgroundColor: isDark ? "#000000" : "#FFFFFF" },
              ]}
              pointerEvents="none"
            >
              <Text
                style={[
                  S.sportCardLabel,
                  isDark && { color: "#F5F5F7" },
                ]}
                numberOfLines={1}
              >
                {item.name === "IceHockey"
                  ? "Ice Hockey"
                  : item.name === "Table Tennis"
                    ? "Table Tennis"
                    : item.name}
              </Text>
            </View>
          </View>
        </TouchableOpacity>
      </Animated.View>
    ),
    [fadeAnim, slideAnim, scaleAnim, openCreateTeamWithSport, isDark],
  );

  const renderSportColumn = useCallback(
    ({ item }) => (
      <View style={S.sportColumn}>
        {item.map((sport) => (
          <View key={sport.name}>{renderSportCard({ item: sport })}</View>
        ))}
      </View>
    ),
    [renderSportCard],
  );

  const INVITE_CARD_BG = ["#27C6E4", "#C4E4A5", "#C7BAD4"];

  const renderInvitationCard = useCallback(
    ({ item, index }) => {
      const logoSource = resolveInvitationLogoSource(item.teamLogo);

      return (
        <Animated.View
          style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}
        >


          <View
            className="relative overflow-hidden"
            style={[
              S.inviteCard,
              {
                backgroundColor: INVITE_CARD_BG[index % 3],
                zIndex: invitations.length - index,
              },
            ]}
          >
            <View className="flex-row items-start gap-4 mb-4">
              {logoSource ? (
                <View style={S.inviteLogoBox}>
                  <Image source={logoSource} style={S.inviteLogoImage} resizeMode="cover" />
                </View>
              ) : (
                <View
                  style={[
                    S.inviteIconBox,
                    { backgroundColor: item.color, shadowColor: item.color },
                  ]}
                >
                  <Ionicons name={item.icon} size={24} color="white" />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <View style={S.inviteTitleRow}>
                  <Text style={[S.inviteTeamName, { flex: 1 }]} numberOfLines={1}>
                    {item.team.charAt(0).toUpperCase() + item.team.slice(1)}
                  </Text>

                </View>
                {[item.sport, item.members].filter(Boolean).length > 0 ? (
                  <Text style={S.inviteSportText}>
                    {[item.sport, item.members].filter(Boolean).join(" • ")}
                  </Text>
                ) : null}


                <View className="flex-row items-center gap-1 w-full mt-1">
                  <Text className="font-semibold">Coach :</Text>
                  <Text className="truncate" numberOfLines={1}>
                    {item.coachName}
                  </Text>
                </View>
              </View>
            </View>
            <TouchableOpacity
              activeOpacity={0.8}
              disabled={acceptingId === item.id}
              onPress={() => handleViewInvitation(item)}
              style={S.inviteActionBtn}
              accessibilityLabel={
                item.isAccepted
                  ? `View RSVP for ${item.team}`
                  : `Accept invitation to join ${item.team}`
              }
              accessibilityRole="button"
              accessibilityState={{
                disabled: acceptingId === item.id,
                busy: acceptingId === item.id,
              }}
            >
              {acceptingId === item.id && (
                <ActivityIndicator size="small" color="#9AEA62" />
              )}
              <Text style={S.inviteActionText}>
                {acceptingId === item.id
                  ? "Joining…"
                  : item.isAccepted
                    ? "View RSVP →"
                    : "Accept & Set Availability →"}
              </Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      );
    },
    [fadeAnim, slideAnim, acceptingId, invitations.length],
  );

  if (loading) return <Loading />;

  return (
    <SafeAreaView style={[S.safe, { backgroundColor: "transparent" }]} edges={[]}>
      <StatusBar
        translucent
        barStyle={isDark ? "light-content" : "dark-content"}
        backgroundColor="transparent"
      />
      <Animated.ScrollView
        style={[S.scroll, { backgroundColor: "transparent" }]}
        contentContainerStyle={[S.scrollContent, { backgroundColor: "transparent" }]}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[T.refresh]}
            tintColor={T.refresh}
          />
        }
      >
        <View style={{ position: "relative", backgroundColor: "transparent" }}>
          <HomeHeroTopGradient accents={HERO_ACCENTS} isDark={isDark} />
          <HomeScrollingHeader />
          {/* Hero sits on the accent wash — no opaque page bg behind it */}
          <View style={S.heroWrap}>
            <HomeHeroCardStack
              cards={HERO_CARDS}
              width={HERO_CARD_W}
              height={HERO_CARD_H}
              peek={HERO_STACK_PEEK}
              isDark={isDark}
              onFrontPress={goToCreateTeam}
            />
          </View>

          <View style={S.upperSections}>
          {/* Explore */}
          <View className="mb-3" style={S.featureSection}>
            <HomeSectionHeading
              label="Explore"
              underline={HEADING_ACCENTS.exploreUnderline}
              underlineWidth={86}
              titleColor={T.text}
              subtitleColor={T.textMuted}
            />

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={S.exploreRow}
            >
              {EXPLORE_ACTIONS.map((action) => (
                <TouchableOpacity
                  key={action.key}
                  onPress={() =>
                    router.push({
                      pathname: action.pathname,
                      params: { backTo: BACK_TO_HOME },
                    })
                  }
                  activeOpacity={0.9}
                  style={S.exploreSportCard}
                  accessibilityLabel={action.label}
                  accessibilityRole="button"
                  accessibilityHint={action.hint}
                >
                  <ExpoImage
                    source={action.image}
                    style={S.exploreSportImage}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                    recyclingKey={`explore-play-${action.key}`}
                    transition={0}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

   


          {/* Featured Games */}
          <View style={S.sportsSection}>
            <HomeSectionHeading
              label="Pick a Sport"
              subtitle="Start a team in your game"
              underline={HEADING_ACCENTS.sportUnderline}
              underlineWidth={72}
              titleColor={T.text}
              subtitleColor={T.textMuted}
            />

            <View style={S.sportsFadeWrapper}>
              <FlatList
                data={sportColumns}
                keyExtractor={(item) => item.map((sport) => sport.name).join("-")}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{
                  gap: 8,
                  paddingHorizontal: 2,
                  paddingRight: 32,
                }}
                initialNumToRender={7}
                renderItem={renderSportColumn}
                accessibilityLabel="Featured games"
                {...FLATLIST_PERF}
              />
            </View>
          </View>
          </View>

          <View style={[S.container, { backgroundColor: T.bg }]}>
          <HomeUpcomingGamesSection
            isSignedIn={isSignedIn}
            onReady={handleUpcomingReady}
            isDark={isDark}
          />

          {/* <HomeTournamentsSection /> */}



          {/* Invitations */}
          <View style={S.inviteSection}>
            <View style={S.inviteHeader}>
              <View>
                <Text style={{ color: T.text, fontFamily: FONT.heading, fontSize: 20 }}>
                  Invitations
                </Text>
                <Text style={[S.inviteSubtitle, { color: T.inviteSubtitle }]}>
                  {invitationCards.filter((i) => !i.isAccepted).length > 0
                    ? `You have ${invitationCards.filter((i) => !i.isAccepted).length} pending invitation${invitationCards.filter((i) => !i.isAccepted).length === 1 ? "" : "s"}`
                    : "No pending invitations"}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => router.push("/(tabs)/invitations")}
                activeOpacity={0.8}
                style={{
                  backgroundColor: isDark ? T.surface : "#FFFFFF",
                  borderWidth: 1,
                  borderColor: isDark ? T.border : "#E5E7EB",
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  borderRadius: 999,
                }}
              >
                <Text style={{ color: T.text, fontFamily: FONT.bodySemi }}>View all</Text>
              </TouchableOpacity>
            </View>

            {invitationsLoading ? (
              <InvitationsSkeleton />
            ) : invitationCards.length > 0 ? (
              <View style={{ gap: 12 }}>
                {invitationCards.map((item, index) => (
                  <View key={item.id || `invitation-${index}`}>
                    {renderInvitationCard({ item, index })}
                  </View>
                ))}
              </View>
            ) : (
              <View
                style={[
                  S.emptyInvite,
                  {
                    backgroundColor: isDark ? T.surface : "#FFFFFF",
                    borderColor: isDark ? T.border : "#E8EBE4",
                  },
                ]}
              >
                <ExpoImage
                  source={INVITES_EMPTY_ICON}
                  style={S.emptyInviteArt}
                  contentFit="contain"
                  cachePolicy="memory-disk"
                  transition={0}
                />
                <Text style={[S.emptyInviteEyebrow, { color: T.textMuted }]}>INBOX</Text>
                <Text style={[S.emptyInviteTitle, { color: T.text }]}>
                  No invitations yet
                </Text>
                <Text style={[S.emptyInviteBody, { color: T.textDim }]}>
                  When a coach invites you to a team, it will land here ready to accept.
                </Text>
                <TouchableOpacity
                  onPress={() => router.push("/(tabs)/invitations")}
                  style={S.emptyInviteBtn}
                  activeOpacity={0.85}
                >
                  <Ionicons name="mail-open-outline" size={16} color="#111827" />
                  <Text style={S.emptyInviteBtnText}>Open invitations</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
          </View>
        </View>
      </Animated.ScrollView>
    </SafeAreaView>
  );
};

export default Index;
