import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import Loading from "@/components/Loading";
import { SPORTS_LIST, HOME_PICK_SPORT_ICONS, HOME_PICK_SPORT_ICONS_DARK } from "@/constants/sports";
import { showToast } from "@/context/ToastContext";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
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
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import { useInvitations } from "@/hooks/useInvitations";
import { useBackendAuth } from "@/context/BackendAuthContext";
import { useRefresh } from "@/hooks/useRefresh";
import { acceptInvitationAPI } from "@/services/PlayerApi";
import { logoRequireMap } from "@/app/team/tabs/helpers";
import HomeUpcomingGamesSection from "@/components/HomeUpcomingGamesSection";
import HomeActivityCard from "@/components/HomeActivityCard";
import HomeTournamentsSection from "@/components/HomeTournamentsSection";
import HomePopularCourtsSection from "@/components/HomePopularCourtsSection";
import HomeGameDayPromo from "@/components/HomeGameDayPromo";
import HomeFooterArt from "@/components/HomeFooterArt";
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
const PICK_SPORT_GLASS_BG = require("../../assets/images/home-chips/pick-sport-glass-bg.jpg");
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
/** ~3.5 tiles wide — 3 full + half of the next (scroll peek). */
const EXPLORE_GAP = 8;
const EXPLORE_CARD = Math.floor((width - 32 - EXPLORE_GAP * 3) / 3.5);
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
/** Glass category chips between header and top hero cards (Hotels / Flight style). */
const HOME_GLASS_CHIPS = [
  {
    key: "courts",
    label: "Courts",
    icon3d: require("../../assets/images/home-chips/courts-3d.png"),
    pathname: "/courts",
  },
  {
    key: "events",
    label: "Events",
    icon3d: require("../../assets/images/home-chips/events-3d.png"),
    pathname: "/events",
  },
  {
    key: "splitBill",
    label: "Split Bill",
    icon3d: require("../../assets/images/home-chips/split-3d.png"),
    pathname: "/tricount",
  },
  {
    key: "tournament",
    label: "Tournament",
    icon3d: require("../../assets/images/home-chips/tournament-3d.png"),
    pathname: "/tournament",
  },
  {
    key: "teams",
    label: "Teams",
    icon3d: require("../../assets/images/home-chips/teams-3d.png"),
    pathname: "/(tabs)/teams",
  },
];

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
  ...HOME_GLASS_CHIPS.map((c) => c.icon3d),
  ...Object.values(HEADING_ACCENTS),
  ...HERO_CARDS.flatMap((card) => (card.image ? [card.image] : [])),
  INVITES_EMPTY_ICON,
  PICK_SPORT_GLASS_BG,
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
    elevation: 0,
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
    elevation: 0,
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
    elevation: 0,
  },
  heroLottie: { position: "absolute", right: -56, bottom: -28 },

  // Sport card — playground wash + crystal glass on top
  sportsSection: { paddingTop: 18, paddingBottom: 12 },
  sportsPopularCard: {
    borderRadius: 28,
    overflow: "hidden",
    paddingTop: 18,
    paddingBottom: 16,
    backgroundColor: "#1a3a1a",
  },
  sportsPopularCardDark: {
    backgroundColor: "#122012",
  },
  sportsPlayground: {
    ...StyleSheet.absoluteFillObject,
  },
  sportsPlaygroundImage: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  sportsPopularHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    marginBottom: 14,
    zIndex: 2,
  },
  sportsPopularContent: {
    zIndex: 2,
  },
  sportsPopularTitleBlock: {
    alignSelf: "flex-start",
    flexShrink: 1,
    paddingRight: 8,
  },
  scoreboardRow: {
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
  },
  scoreboardTile: {
    width: 20,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#111111",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "#2A2A2E",
    marginLeft: -StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  scoreboardTileFirst: {
    marginLeft: 0,
    borderTopLeftRadius: 4,
    borderBottomLeftRadius: 4,
  },
  scoreboardTileLast: {
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  scoreboardTileSpace: {
    width: 12,
    backgroundColor: "#111111",
  },
  scoreboardTileDark: {
    backgroundColor: "#0A0A0A",
    borderColor: "#3F3F46",
  },
  scoreboardFlipStage: {
    width: "100%",
    height: 28,
    overflow: "hidden",
  },
  scoreboardReel: {
    width: "100%",
  },
  scoreboardReelItem: {
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  scoreboardLetter: {
    fontFamily: FONT.heading,
    fontSize: 14,
    color: "#F5F5F7",
    letterSpacing: 0,
    lineHeight: 16,
    includeFontPadding: false,
    textAlign: "center",
  },
  scoreboardLetterAccent: {
    color: LIME,
  },
  sportsPopularShowAll: {
    fontSize: 14,
    fontFamily: FONT.bodySemi,
    color: "#7C6CF0",
    paddingTop: 4,
  },
  sportsPopularShowAllDark: {
    color: "#A78BFA",
  },
  sportsPopularRow: {
    paddingHorizontal: 14,
    gap: 16,
    paddingRight: 22,
    alignItems: "flex-start",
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
  sportCardTouch: { alignItems: "center", width: 108 },
  sportColumn: { gap: 8 },
  sportSquircle: {
    width: 108,
    height: 108,
    borderRadius: 26,
    overflow: "hidden",
    backgroundColor: "#E8ECF1",
  },
  sportSquircleDark: {
    backgroundColor: "#2A2A2E",
  },
  sportSquircleGlassBorder: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.55)",
  },
  sportSquircleGlassBorderDark: {
    borderColor: "rgba(255,255,255,0.4)",
  },
  sportCardLabel: {
    marginTop: 10,
    fontSize: 14,
    color: "#1B2B4A",
    fontFamily: FONT.heading,
    textAlign: "center",
    letterSpacing: 0.3,
    width: "100%",
  },
  sportIconImage: {
    width: "100%",
    // Taller than the frame + bottom-anchored so top is cropped, bottom stays full
    height: "118%",
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  sportImageWrap: {
    width: "100%",
    height: "100%",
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
    elevation: 0,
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
    elevation: 0,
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
    elevation: 0,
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
    elevation: 0,
  },
  inviteActionText: { color: "#ffffff", fontFamily: FONT.bodyBold, fontSize: 12 },

  // Explore — Courts “PLAY YOUR GAME” card style (one scrolling row)
  featureSection: { paddingTop: 18, paddingBottom: 4 },
  exploreRow: {
    gap: EXPLORE_GAP,
    paddingRight: 8,
  },
  exploreSportCard: {
    width: EXPLORE_CARD,
    height: EXPLORE_CARD,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: "#111111",
  },
  exploreSportImage: {
    width: "100%",
    height: "100%",
  },
  /** Glass border flush to all four inside edges — no inset gap */
  exploreGlassInset: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 14,
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.48)",
  },
  exploreGlassInsetDark: {
    borderColor: "rgba(255,255,255,0.36)",
  },

  // Glass category chips (Hotels / Flight style)
  glassChipRow: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 12,
    paddingRight: 28,
  },
  glassChipShadow: {
    borderRadius: 999,
    shadowColor: "#0B1220",
    shadowOpacity: Platform.OS === "ios" ? 0.16 : 0,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 0,
  },
  glassChip: {
    flexDirection: "row",
    alignItems: "center",
    height: 48,
    paddingLeft: 5,
    paddingRight: 16,
    borderRadius: 999,
    overflow: "hidden",
    gap: 9,
  },
  glassChipActive: {
    backgroundColor: "rgba(17,17,17,0.94)",
  },
  glassChipActiveDark: {
    backgroundColor: "rgba(245,245,247,0.96)",
  },
  /** Clear crystal glass — tint comes from the hero wash behind, not gray fill */
  glassChipIdle: {
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  glassChipIdleDark: {
    backgroundColor: "rgba(255,255,255,0.10)",
  },
  glassChipDepth: {
    ...StyleSheet.absoluteFillObject,
  },
  glassChipSheen: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "58%",
  },
  glassChipRim: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.78)",
  },
  glassChipRimDark: {
    borderColor: "rgba(255,255,255,0.42)",
  },
  glassChipRimInner: {
    ...StyleSheet.absoluteFillObject,
    margin: 1.5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.35)",
  },
  glassChipRimInnerDark: {
    borderColor: "rgba(255,255,255,0.16)",
  },
  /** Frosted white icon well (idle) */
  glassChipIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.88)",
  },
  glassChipIconWrapDark: {
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  /** Active pill — solid white well */
  glassChipIconWrapSolid: {
    backgroundColor: "#FFFFFF",
  },
  glassChipIconSheen: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "55%",
  },
  glassChipIconRim: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.95)",
  },
  glassChipIconRimDark: {
    borderColor: "rgba(255,255,255,0.4)",
  },
  glassChipIconImage: {
    width: 28,
    height: 28,
    zIndex: 1,
  },
  glassChipLabel: {
    fontFamily: FONT.bodySemi,
    fontSize: 14,
    letterSpacing: -0.2,
  },
});

const SCOREBOARD_TILE_H = 28;
const SCOREBOARD_ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Soft settle — ease out hard so it glides onto the letter. */
const SCOREBOARD_EASE = Easing.bezier(0.16, 1, 0.3, 1);

function randomLetter(exclude) {
  let ch = SCOREBOARD_ALPHA[Math.floor(Math.random() * SCOREBOARD_ALPHA.length)];
  if (exclude && SCOREBOARD_ALPHA.length > 1) {
    while (ch === exclude) {
      ch = SCOREBOARD_ALPHA[Math.floor(Math.random() * SCOREBOARD_ALPHA.length)];
    }
  }
  return ch;
}

function buildReel(fromChar, toChar) {
  const midCount = 4 + Math.floor(Math.random() * 3); // 4–6 intermediates
  const reel = [fromChar];
  let prev = fromChar;
  for (let i = 0; i < midCount; i++) {
    const next = randomLetter(prev);
    reel.push(next);
    prev = next;
  }
  if (reel[reel.length - 1] === toChar) {
    reel[reel.length - 1] = randomLetter(toChar);
  }
  reel.push(toChar);
  return reel;
}

/** One tile — butter-smooth reel; settled letter always stays visible (no empty/flicker). */
function ScoreboardFlipTile({
  char,
  accent,
  isDark,
  isFirst,
  isLast,
  isSpace,
  flipToken = 0,
}) {
  const [display, setDisplay] = useState(char);
  const [reel, setReel] = useState(null); // null = resting on `display`
  const offset = useRef(new Animated.Value(0)).current;
  const animRef = useRef(null);
  const busyRef = useRef(false);
  const displayRef = useRef(char);
  const targetRef = useRef(char);
  targetRef.current = char;

  useEffect(() => {
    if (isSpace || !flipToken) return undefined;
    // Don't interrupt an in-flight reel — that was causing empty tiles / flicker.
    if (busyRef.current) return undefined;

    const from = displayRef.current || targetRef.current;
    const to = targetRef.current;
    const nextReel = buildReel(from, to);
    const distance = (nextReel.length - 1) * SCOREBOARD_TILE_H;
    const duration = 560 + (nextReel.length - 1) * 75;

    busyRef.current = true;
    offset.setValue(0);
    setReel(nextReel);

    const handle = requestAnimationFrame(() => {
      const anim = Animated.timing(offset, {
        toValue: -distance,
        duration,
        easing: SCOREBOARD_EASE,
        useNativeDriver: true,
      });
      animRef.current = anim;
      anim.start(({ finished }) => {
        // Reset offset FIRST so the letter never sits off-screen for a frame.
        offset.setValue(0);
        displayRef.current = to;
        setDisplay(to);
        setReel(null);
        busyRef.current = false;
        if (!finished) {
          displayRef.current = targetRef.current;
          setDisplay(targetRef.current);
        }
      });
    });

    return () => {
      cancelAnimationFrame(handle);
      // Only soft-cancel if this effect is torn down mid-flight.
      if (busyRef.current) {
        animRef.current?.stop?.();
        offset.setValue(0);
        displayRef.current = targetRef.current;
        setDisplay(targetRef.current);
        setReel(null);
        busyRef.current = false;
      }
    };
  }, [flipToken, isSpace, offset]);

  if (isSpace) {
    return (
      <View
        style={[
          S.scoreboardTile,
          S.scoreboardTileSpace,
          isDark && S.scoreboardTileDark,
          isFirst && S.scoreboardTileFirst,
          isLast && S.scoreboardTileLast,
        ]}
      />
    );
  }

  const letterStyle = [S.scoreboardLetter, accent && S.scoreboardLetterAccent];
  const tileStyle = [
    S.scoreboardTile,
    isDark && S.scoreboardTileDark,
    isFirst && S.scoreboardTileFirst,
    isLast && S.scoreboardTileLast,
  ];

  return (
    <View style={tileStyle}>
      <View style={S.scoreboardFlipStage}>
        {reel ? (
          <Animated.View
            style={[S.scoreboardReel, { transform: [{ translateY: offset }] }]}
          >
            {reel.map((ch, i) => (
              <View key={`r-${i}`} style={S.scoreboardReelItem}>
                <Text style={letterStyle}>{ch}</Text>
              </View>
            ))}
          </Animated.View>
        ) : (
          <View style={S.scoreboardReelItem}>
            <Text style={letterStyle}>{display}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

/** Scoreboard heading — random tiles periodically flip like a live board. */
function ScoreboardHeading({ text = "PICK A SPORT", isDark = false }) {
  const chars = useMemo(() => String(text).toUpperCase().split(""), [text]);
  const sportStart = chars.join("").lastIndexOf("SPORT");
  const letterIndexes = useMemo(
    () => chars.map((c, i) => (c === " " ? -1 : i)).filter((i) => i >= 0),
    [chars],
  );
  const [flipTokens, setFlipTokens] = useState(() => chars.map(() => 0));
  const focusedRef = useRef(true);

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      return () => {
        focusedRef.current = false;
      };
    }, []),
  );

  useEffect(() => {
    if (!letterIndexes.length) return undefined;
    let lastPicks = [];
    const tick = () => {
      if (!focusedRef.current) return;
      const picks = new Set();
      let guard = 0;
      while (picks.size < 1 && letterIndexes.length && guard < 20) {
        guard += 1;
        const idx =
          letterIndexes[Math.floor(Math.random() * letterIndexes.length)];
        if (lastPicks.includes(idx) && letterIndexes.length > 2) continue;
        picks.add(idx);
      }
      lastPicks = [...picks];
      setFlipTokens((prev) => {
        const next = [...prev];
        picks.forEach((i) => {
          next[i] = (next[i] || 0) + 1;
        });
        return next;
      });
    };
    const kickoff = setTimeout(tick, 1800);
    const id = setInterval(tick, 4800);
    return () => {
      clearTimeout(kickoff);
      clearInterval(id);
    };
  }, [letterIndexes]);

  return (
    <View
      style={S.scoreboardRow}
      accessibilityRole="header"
      accessibilityLabel={text}
    >
      {chars.map((ch, i) => (
        <ScoreboardFlipTile
          key={`sb-${i}`}
          char={ch}
          isSpace={ch === " "}
          accent={sportStart >= 0 && i >= sportStart && i < sportStart + 5}
          isDark={isDark}
          isFirst={i === 0}
          isLast={i === chars.length - 1}
          flipToken={flipTokens[i]}
        />
      ))}
    </View>
  );
}

function GlassSportChip({ chip, active, isDark, onPress }) {
  const labelColor = active
    ? isDark
      ? "#111111"
      : "#FFFFFF"
    : isDark
      ? "#FFFFFF"
      : "#111827";

  return (
    <View style={S.glassChipShadow}>
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={chip.label}
        style={[
          S.glassChip,
          active
            ? [S.glassChipActive, isDark && S.glassChipActiveDark]
            : [S.glassChipIdle, isDark && S.glassChipIdleDark],
        ]}
      >
        {!active ? (
          <>
            {/* Real frost on iOS only — Android stays clear translucent (no BlurView lag) */}
            {Platform.OS === "ios" ? (
              <BlurView
                pointerEvents="none"
                intensity={42}
                tint="default"
                style={StyleSheet.absoluteFillObject}
              />
            ) : null}
            <LinearGradient
              pointerEvents="none"
              colors={
                isDark
                  ? [
                      "rgba(255,255,255,0.16)",
                      "rgba(255,255,255,0.05)",
                      "rgba(255,255,255,0.02)",
                    ]
                  : [
                      "rgba(255,255,255,0.42)",
                      "rgba(255,255,255,0.12)",
                      "rgba(255,255,255,0.04)",
                    ]
              }
              locations={[0, 0.55, 1]}
              style={S.glassChipDepth}
            />
            <LinearGradient
              pointerEvents="none"
              colors={[
                "rgba(255,255,255,0.72)",
                "rgba(255,255,255,0.18)",
                "rgba(255,255,255,0)",
              ]}
              locations={[0, 0.45, 1]}
              style={S.glassChipSheen}
            />
            <View
              pointerEvents="none"
              style={[S.glassChipRim, isDark && S.glassChipRimDark]}
            />
            <View
              pointerEvents="none"
              style={[S.glassChipRimInner, isDark && S.glassChipRimInnerDark]}
            />
          </>
        ) : (
          <>
            <LinearGradient
              pointerEvents="none"
              colors={
                isDark
                  ? ["rgba(255,255,255,0.4)", "rgba(255,255,255,0)"]
                  : ["rgba(255,255,255,0.2)", "rgba(255,255,255,0)"]
              }
              style={S.glassChipSheen}
            />
            <View
              pointerEvents="none"
              style={[
                S.glassChipRim,
                {
                  borderColor: isDark
                    ? "rgba(0,0,0,0.08)"
                    : "rgba(255,255,255,0.2)",
                },
              ]}
            />
          </>
        )}
        <View
          style={[
            S.glassChipIconWrap,
            !active && isDark && S.glassChipIconWrapDark,
            active && S.glassChipIconWrapSolid,
          ]}
        >
          {!active ? (
            <>
              <LinearGradient
                pointerEvents="none"
                colors={[
                  "rgba(255,255,255,0.65)",
                  "rgba(255,255,255,0.15)",
                  "rgba(255,255,255,0)",
                ]}
                locations={[0, 0.5, 1]}
                style={S.glassChipIconSheen}
              />
              <View
                pointerEvents="none"
                style={[
                  S.glassChipIconRim,
                  isDark && S.glassChipIconRimDark,
                ]}
              />
            </>
          ) : null}
          <ExpoImage
            source={chip.icon3d}
            style={S.glassChipIconImage}
            contentFit="contain"
            cachePolicy="memory-disk"
            recyclingKey={`home-chip-${chip.key}`}
            transition={0}
          />
        </View>
        <Text style={[S.glassChipLabel, { color: labelColor }]}>{chip.label}</Text>
      </TouchableOpacity>
    </View>
  );
}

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
function InvitationsSkeleton({ isDark = false }) {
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
            backgroundColor: isDark ? "#27272A" : "#E5E7EB",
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

/** Survives remounts so revisiting Home never flashes the full-screen Loading gate. */
let homeScreenWarmed = false;

// ─── Component ───────────────────────────────────────────────────────────────
const Index = () => {
  const [loading, setLoading] = useState(() => !homeScreenWarmed);
  const [acceptingId, setAcceptingId] = useState(null);
  const router = useRouter();
  const { isSignedIn } = useBackendAuth();
  const { isDark } = useAppearance();
  const T = isDark ? HOME_THEME.dark : HOME_THEME.light;
  // Always use light sport art — dark variants look washed out on the glass playground.
  const sportsForTheme = sportsLight;
  const { invitations, isLoading: invitationsLoading, fetchInvitations } = useInvitations();
  const upcomingRefreshRef = useRef(null);
  const handleUpcomingReady = useCallback(({ refresh }) => {
    upcomingRefreshRef.current = () => refresh({ force: true });
  }, []);
  const { refreshing, onRefresh } = useRefresh(async () => {
    await fetchInvitations({ force: true });
    await upcomingRefreshRef.current?.();
  });

  const alreadyWarm = homeScreenWarmed;
  const fadeAnim = useRef(new Animated.Value(alreadyWarm ? 1 : 0)).current;
  const slideAnim = useRef(new Animated.Value(alreadyWarm ? 0 : 30)).current;
  const scaleAnim = useRef(new Animated.Value(alreadyWarm ? 1 : 0.95)).current;

  useEffect(() => {
    if (homeScreenWarmed) {
      setLoading(false);
      return;
    }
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
    ]).start(() => {
      homeScreenWarmed = true;
      setLoading(false);
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (isSignedIn) fetchInvitations();
    }, [isSignedIn, fetchInvitations]),
  );

  // Coming back from a pill page → glide the pill row back to the start
  const chipScrollRef = useRef(null);
  const chipScrollX = useRef(0);
  const chipLeftHome = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (chipLeftHome.current && chipScrollX.current > 4) {
        const t = setTimeout(() => {
          chipScrollRef.current?.scrollTo({ x: 0, y: 0, animated: true });
        }, 120);
        chipLeftHome.current = false;
        return () => {
          clearTimeout(t);
          chipLeftHome.current = true;
        };
      }
      chipLeftHome.current = false;
      return () => {
        chipLeftHome.current = true;
      };
    }, []),
  );

  const invitationCards = useMemo(
    () =>
      invitations
        .filter(
          (inv) =>
            !inv.teamDeleted &&
            !inv.isRemoved &&
            !inv.isRevoked &&
            !inv.isExpired &&
            inv.isActive !== false &&
            (inv.canAccept || inv.isAccepted),
        )
        .sort(
          (left, right) =>
            getInvitationSortTimestamp(right) - getInvitationSortTimestamp(left),
        )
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
          color: "#010911",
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
        })),
    [invitations],
  );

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
    router.push({
      pathname: "/(tabs)/CreateTeam",
      params: { backTo: BACK_TO_HOME },
    });
  }, [router]);

  const openCreateTeamWithSport = useCallback(
    (sportName) => {
      router.push({
        pathname: "/(tabs)/CreateTeam",
        params: { sport: sportName, backTo: BACK_TO_HOME },
      });
    },
    [router],
  );

  const animStyle = {
    opacity: fadeAnim,
    transform: [{ translateY: slideAnim }, { scale: scaleAnim }],
  };

  const sportDisplayName = useCallback((name) => {
    if (name === "IceHockey") return "Ice Hockey";
    return name;
  }, []);

  const renderSportCard = useCallback(
    ({ item }) => (
      <TouchableOpacity
        style={S.sportCardTouch}
        accessibilityLabel={`${item.name} sport`}
        accessibilityRole="button"
        accessibilityHint={`Create a ${item.name} team`}
        activeOpacity={0.85}
        onPress={() => openCreateTeamWithSport(item.name)}
      >
          <View style={[S.sportSquircle, isDark && S.sportSquircleDark]}>
          <ExpoImage
            source={item.icon}
            style={S.sportIconImage}
            contentFit="cover"
            contentPosition="bottom"
            cachePolicy="memory-disk"
            recyclingKey={`pick-${item.name}-${isDark ? "d" : "l"}`}
            transition={0}
          />
          <View
            pointerEvents="none"
            style={[
              S.sportSquircleGlassBorder,
              isDark && S.sportSquircleGlassBorderDark,
            ]}
          />
        </View>
        <Text
          style={[S.sportCardLabel, isDark && { color: "#F5F5F7" }]}
          numberOfLines={1}
        >
          {sportDisplayName(item.name)}
        </Text>
      </TouchableOpacity>
    ),
    [openCreateTeamWithSport, isDark, sportDisplayName],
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
    <SafeAreaView style={[S.safe, { backgroundColor: T.bg }]} edges={[]}>
      <StatusBar
        translucent
        barStyle={isDark ? "light-content" : "dark-content"}
        backgroundColor="transparent"
      />
      <Animated.ScrollView
        style={[S.scroll, { backgroundColor: T.bg }]}
        contentContainerStyle={[S.scrollContent, { backgroundColor: T.bg }]}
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

          <ScrollView
            ref={chipScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={S.glassChipRow}
            scrollEventThrottle={32}
            onScroll={(e) => {
              chipScrollX.current = e.nativeEvent.contentOffset.x;
            }}
          >
            {HOME_GLASS_CHIPS.map((chip) => (
              <GlassSportChip
                key={chip.key}
                chip={chip}
                active={chip.key === "courts"}
                isDark={isDark}
                onPress={() => {
                  router.push({
                    pathname: chip.pathname,
                    params: { backTo: BACK_TO_HOME },
                  });
                }}
              />
            ))}
          </ScrollView>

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
          {/* Explore — temporarily hidden; keep for restore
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
                  <View
                    pointerEvents="none"
                    style={[S.exploreGlassInset, isDark && S.exploreGlassInsetDark]}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
          */}

          {/* Pick a Sport — playground wash + frosted glass */}
          <View style={S.sportsSection}>
            <View style={[S.sportsPopularCard, isDark && S.sportsPopularCardDark]}>
              {/* Pre-baked glassmorphism playground (no runtime BlurView) */}
              <View pointerEvents="none" style={S.sportsPlayground}>
                <ExpoImage
                  source={PICK_SPORT_GLASS_BG}
                  style={S.sportsPlaygroundImage}
                  contentFit="cover"
                  contentPosition="center"
                  cachePolicy="memory-disk"
                  recyclingKey="pick-sport-glass-bg"
                  transition={0}
                />
              </View>

              <View style={S.sportsPopularHeader}>
                <View style={S.sportsPopularTitleBlock}>
                  <ScoreboardHeading text="Pick a Sport" isDark={isDark} />
                </View>
              </View>

              <View style={S.sportsPopularContent}>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ backgroundColor: "rgba(0,0,0,0)" }}
                  contentContainerStyle={S.sportsPopularRow}
                  accessibilityLabel="Pick a sport"
                >
                  {sportsForTheme.map((item) => (
                    <View key={item.name}>{renderSportCard({ item })}</View>
                  ))}
                </ScrollView>
              </View>
            </View>
          </View>

          <HomePopularCourtsSection isDark={isDark} />
          <HomeGameDayPromo isDark={isDark} />
          </View>

          <View style={[S.container, { backgroundColor: T.bg }]}>
          <HomeUpcomingGamesSection
            isSignedIn={isSignedIn}
            onReady={handleUpcomingReady}
            isDark={isDark}
          />

          <HomeActivityCard isDark={isDark} />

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
              <InvitationsSkeleton isDark={isDark} />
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
          <HomeFooterArt />
          </View>
        </View>
      </Animated.ScrollView>
    </SafeAreaView>
  );
};

export default Index;
